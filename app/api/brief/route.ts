import { generateText, Output, gateway, transcribe } from 'ai'
import { z } from 'zod'
import { findQuote } from '@/lib/quotes'
import { rulesAudit } from '@/lib/rules-audit'
import { TBC, type BriefResult } from '@/lib/brief-types'

export const maxDuration = 60

const MODEL = 'google/gemini-3.8-flash'
const MAX_TEXT = 12000
const MAX_FILE_BYTES = 5 * 1024 * 1024
const ALLOWED_MEDIA = /^(image\/(png|jpeg|webp|gif|heic)|application\/pdf|audio\/(webm|ogg|mpeg|mp4|wav|x-m4a|m4a|aac))(;.*)?$/i
const SUPPORTED_MEDIA_LABEL = 'PNG, JPEG, WebP, GIF, HEIC, PDF, or WebM, Ogg, MP3, MP4/M4A, WAV, or AAC audio'

const requestSchema = z.object({
  text: z.string().max(MAX_TEXT).default(''),
  file: z
    .object({
      mediaType: z.string().regex(ALLOWED_MEDIA),
      data: z.string().max(Math.ceil(MAX_FILE_BYTES * 1.37)),
      name: z.string().max(200).optional(),
    })
    .nullable()
    .optional(),
})

const SECTION_KEYS = [
  ['overview', 'Summary'],
  ['goals', 'Goals'],
  ['scope', 'Scope & deliverables'],
  ['timeline', 'Timeline'],
  ['budget', 'Budget & constraints'],
  ['content', 'Content & assets'],
  ['approvals', 'Approvals & revisions'],
] as const

const analysisSchema = z.object({
  sourceText: z
    .string()
    .describe(
      'Verbatim text of the client message from the attachment (transcribe screenshots, PDFs and voice notes word for word). Empty string if there is no attachment.',
    ),
  projectTitle: z.string().describe('Short neutral title, e.g. "B2B website redesign"'),
  projectType: z.string().describe('One or two words, e.g. "Website", "Mobile app", "Branding"'),
  requirements: z
    .array(
      z.object({
        status: z.enum(['confirmed', 'unclear', 'missing']),
        topic: z.string().describe('Short topic, e.g. "Page count", "Visual style", "Deadline"'),
        statement: z.string().describe('One plain sentence describing the requirement or gap'),
        quote: z
          .string()
          .describe('Exact substring copied from the client text. Required for confirmed and unclear. Empty for missing.'),
      }),
    )
    .describe('Every point the client stated (confirmed), stated vaguely (unclear), or left out but needs (missing)'),
  assumptions: z
    .array(
      z.object({
        statement: z.string().describe('Something a builder would silently assume but the client never said'),
        confidence: z.enum(['fairly_sure', 'guessing']),
      }),
    )
    .describe('3-5 implicit assumptions to surface'),
  risks: z
    .array(
      z.object({
        level: z.enum(['high', 'medium', 'low']),
        label: z
          .string()
          .describe('e.g. "Vague deliverable", "No deadline", "Undefined approvals", "Unpaid revisions", "Open-ended scope"'),
        explanation: z.string(),
        quote: z.string().describe('Exact substring from the client text that causes the risk, or empty if it is an omission'),
      }),
    )
    .describe('Scope risks ranked highest first'),
  brief: z
    .object(
      Object.fromEntries(
        SECTION_KEYS.map(([key, label]) => [
          key,
          z.string().describe(`${label}: only facts the client stated. Write exactly "${TBC}" if not stated.`),
        ]),
      ) as Record<(typeof SECTION_KEYS)[number][0], z.ZodString>,
    )
    .describe('Draft brief built ONLY from confirmed details'),
  deliverables: z.array(
    z.object({
      item: z.string(),
      status: z.enum(['confirmed', 'to_be_confirmed']),
      quote: z.string().describe('Exact substring backing a confirmed deliverable, else empty'),
    }),
  ),
  questions: z
    .array(
      z.object({
        question: z.string().describe('Friendly, specific question to send the client'),
        reason: z.string().describe('Why the answer matters to scope or price, under 15 words'),
      }),
    )
    .describe('4-8 questions ranked by impact on price and schedule, most important first'),
})

const SYSTEM = `You audit client project requests for freelance developers and designers.
Your job is to separate what the client actually said from what they left vague or out.

Hard rules:
- Never invent features, page counts, deadlines, budgets, technologies or people the client did not mention.
- Every "confirmed" or "unclear" requirement MUST include a quote that is an exact, contiguous substring of the client's text (copy characters exactly, keep it short: 2-12 words).
- "confirmed" = the client stated it clearly. "unclear" = the client mentioned it with vague or subjective wording (e.g. "modern", "quickly", "simple", "maybe"). "missing" = an essential decision for this kind of project that the client never mentioned (quote must be empty).
- Always check for missing: deadline/date, budget, page or screen count, content ownership (text, images), decision maker/sign-off, revision rounds, hosting/maintenance where relevant.
- The draft brief uses only confirmed facts; any unknown field must be exactly "${TBC}". Unclear facts may be included only with "(to be confirmed)" after them.
- Questions should be concrete and easy to answer (offer options where useful).
- Plain, neutral language. No marketing tone.`

function id() {
  return crypto.randomUUID()
}

export async function POST(req: Request) {
  const started = Date.now()
  let body: z.infer<typeof requestSchema>
  try {
    body = requestSchema.parse(await req.json())
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fileIssue = error.issues.find((issue) => issue.path[0] === 'file')
      if (fileIssue?.path.includes('mediaType')) {
        return Response.json({ error: `Unsupported attachment type. Use ${SUPPORTED_MEDIA_LABEL}.` }, { status: 415 })
      }
      if (fileIssue?.path.includes('data')) {
        return Response.json({ error: 'Attachments must be 5 MB or smaller. Try a smaller file or shorter recording.' }, { status: 413 })
      }
      if (error.issues.some((issue) => issue.path[0] === 'text')) {
        return Response.json({ error: 'The message is too long. Please keep it under 12,000 characters.' }, { status: 413 })
      }
    }
    return Response.json({ error: 'Invalid request. Paste a message or attach a supported file.' }, { status: 400 })
  }

  const text = body.text.trim()
  const file = body.file ?? null
  if (!text && !file) {
    return Response.json({ error: 'Paste a client message or attach a file first.' }, { status: 400 })
  }
  if (!file && text.length < 15) {
    return Response.json({ error: 'Add a little more detail (at least 15 characters), or choose a sample inquiry.' }, { status: 400 })
  }

  let attachmentTranscript = ''
  const audioFile = file?.mediaType.toLowerCase().startsWith('audio/') ? file : null
  const visualFile = audioFile ? null : file
  const content: Array<{ type: 'text'; text: string } | { type: 'file'; mediaType: string; data: string; filename?: string }> = []
  if (text) {
    content.push({ type: 'text', text: `CLIENT MESSAGE (pasted text):\n<<<\n${text}\n>>>` })
  }
  if (audioFile) {
    content.push({ type: 'text', text: 'A voice recording is attached. Transcribe it word for word, then analyze only what was actually said.' })
  } else if (visualFile) {
    content.push({
      type: 'text',
      text: 'The client message is also attached. Transcribe its words verbatim into sourceText, then quote from that transcription.',
    })
    content.push({ type: 'file', mediaType: visualFile.mediaType.split(';')[0], data: visualFile.data, ...(visualFile.name ? { filename: visualFile.name } : {}) })
  }

  try {
    // The AI SDK Gateway reads this server-only variable automatically. Never expose it to the browser.
    if (!process.env.AI_GATEWAY_API_KEY?.trim() && !process.env.VERCEL_OIDC_TOKEN?.trim()) {
      throw new Error('AI Gateway credentials are missing. Set AI_GATEWAY_API_KEY in the server environment.')
    }

    if (audioFile) {
      const audio = Buffer.from(audioFile.data, 'base64')
      const transcription = await transcribe({
        model: gateway.transcriptionModel('google/gemini-3.5-transcribe'),
        audio,
        abortSignal: req.signal,
        maxRetries: 1,
      })
      attachmentTranscript = transcription.text.trim()
      if (!attachmentTranscript) throw new Error('The transcription service returned no speech. Try a clearer recording or use live voice transcription.')
      content.push({ type: 'text', text: `CLIENT MESSAGE (transcribed voice note):\n<<<\n${attachmentTranscript}\n>>>` })
    }

    const { output } = await generateText({
      model: MODEL,
      system: SYSTEM,
      output: Output.object({ schema: analysisSchema }),
      messages: [{ role: 'user', content }],
      abortSignal: req.signal,
    })

    const transcript = visualFile ? output.sourceText.trim() : attachmentTranscript
    const sourceText = [text, transcript].filter(Boolean).join('\n\n— From attachment —\n\n')

    const verify = (quote: string) => (quote ? findQuote(sourceText, quote) : null)

    const requirements = output.requirements.map((r) => {
      if (r.status === 'missing') return { id: id(), ...r, quote: '' }
      const match = verify(r.quote)
      if (match) return { id: id(), ...r, quote: match.text }
      return { id: id(), ...r, status: 'unclear' as const, quote: '', unverified: true }
    })

    const result: BriefResult = {
      sourceText,
      projectTitle: output.projectTitle,
      projectType: output.projectType,
      requirements,
      assumptions: output.assumptions.map((a) => ({ id: id(), ...a })),
      risks: output.risks.map((r) => ({ id: id(), ...r, quote: verify(r.quote)?.text ?? '' })),
      sections: [
        ...SECTION_KEYS.map(([key, label]) => ({
          key,
          label,
          value: output.brief[key]?.trim() || TBC,
        })),
        {
          key: 'missing',
          label: 'Missing info',
          value: requirements.filter((r) => r.status !== 'confirmed').map((r) => `• ${r.topic}: ${r.statement}`).join('\n') || 'None identified.',
        },
      ],
      deliverables: output.deliverables.map((d) => {
        const match = verify(d.quote)
        return {
          id: id(),
          item: d.item,
          status: d.status === 'confirmed' && match ? ('confirmed' as const) : ('to_be_confirmed' as const),
          quote: match?.text ?? '',
          done: false,
        }
      }),
      questions: output.questions.map((q) => ({ id: id(), ...q })),
      elapsedMs: Date.now() - started,
      engine: 'ai',
    }

    return Response.json(result)
  } catch (error) {
    const details = describeAiError(error)
    console.error(`[brief] AI request failed (HTTP ${details.status ?? 'unknown'}${details.code ? `, code ${details.code}` : ''})`, details.message)
    const fallbackText = [text, attachmentTranscript].filter(Boolean).join('\n\n— From voice note —\n\n')
    if (!fallbackText) {
      const reason = details.message.toLowerCase().includes('credentials are missing')
        ? 'The server is missing its AI Gateway key. Add AI_GATEWAY_API_KEY to the deployment environment.'
        : details.message.toLowerCase().includes('returned no speech')
          ? 'No clear speech was detected in the audio. Try a clearer recording or use Record voice note to add live text.'
        : `The attachment could not be read by the AI service${details.status ? ` (HTTP ${details.status})` : ''}. Try another supported file, or use the voice transcription in the message box.`
      return Response.json(
        { error: reason },
        { status: 503 },
      )
    }
    const fallback = { ...rulesAudit(fallbackText, started), engine: 'rules' } satisfies BriefResult
    return Response.json({
      ...fallback,
      ...(file ? {
        warning: audioFile && attachmentTranscript
          ? 'Your voice note was transcribed. The AI structuring service was unavailable, so this draft uses the local rules audit.'
          : 'The attachment could not be read, so only the text in the message box was processed. Try another supported file or use live voice transcription.',
      } : {}),
    })
  }
}

function describeAiError(error: unknown): { status?: number; code?: string; message: string } {
  const parts: unknown[] = [error]
  let status: number | undefined
  let code: string | undefined
  const messages: string[] = []

  while (parts.length) {
    const current = parts.shift()
    if (!current || typeof current !== 'object') {
      if (typeof current === 'string') messages.push(current)
      continue
    }
    const record = current as Record<string, unknown>
    if (typeof record.message === 'string') messages.push(record.message)
    if (typeof record.statusCode === 'number') status ??= record.statusCode
    if (typeof record.status === 'number') status ??= record.status
    if (typeof record.code === 'string') code ??= record.code
    if (record.response && typeof record.response === 'object') {
      const response = record.response as Record<string, unknown>
      if (typeof response.status === 'number') status ??= response.status
      if (typeof response.statusCode === 'number') status ??= response.statusCode
    }
    if (typeof record.responseBody === 'string' && record.responseBody.trim()) messages.push(record.responseBody)
    if (record.cause) parts.push(record.cause)
  }

  return { status, code, message: messages.join(' | ') || 'Unknown AI provider error' }
}
