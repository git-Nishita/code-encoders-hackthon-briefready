import { generateText, Output } from 'ai'
import { z } from 'zod'
import { extractPdfText } from '@/lib/extract-pdf-text'
import { findQuote } from '@/lib/quotes'
import { rulesAudit } from '@/lib/rules-audit'
import { verifyBriefSections } from '@/lib/verify-brief'
import { TBC, type BriefResult } from '@/lib/brief-types'

export const maxDuration = 60

const MODEL = process.env.BRIEFREADY_MODEL ?? 'google/gemini-3.5-flash'
const MAX_TEXT = 12000
const MAX_FILE_BYTES = 6 * 1024 * 1024
const ALLOWED_MEDIA = /^(image\/(png|jpeg|jpg|webp|gif|heic|heif|bmp)|application\/(pdf|x-pdf)|audio\/(webm|ogg|mpeg|mp3|mp4|wav|x-wav|wave|x-m4a|m4a|aac|flac|opus))(;.*)?$/i

function normalizeMediaType(mediaType: string): string {
  const base = mediaType.split(';')[0].trim().toLowerCase()
  if (base === 'image/jpg') return 'image/jpeg'
  if (base === 'application/x-pdf') return 'application/pdf'
  return base
}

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
  ['overview', 'Project overview'],
  ['goals', 'Goals'],
  ['scope', 'Scope & features'],
  ['timeline', 'Timeline'],
  ['budget', 'Budget'],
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
  mindChanges: z
    .array(
      z.object({
        earlier: z.string().describe('What the client initially asked for or said'),
        updated: z.string().describe('The newer decision, replacement, or cancellation'),
        quote: z.string().describe('Exact substring from the client text showing the reversal'),
      }),
    )
    .default([])
    .describe('Any places in a multi-turn chat where the client changed their mind or cancelled an earlier point'),
})

const SYSTEM = `You audit client project requests for freelance developers and designers.
Your job is to separate what the client actually said from what they left vague or out.

Hard rules:
- Never invent features, page counts, deadlines, budgets, technologies or people the client did not mention.
- Understand long, messy multi-turn chats (WhatsApp/email) including mixed English and Hindi/Hinglish (e.g. "thoda modern", "hata do", "35 hazar", "pehle X ab Y").
- If the client changes their mind later in the thread (e.g. removes a feature, updates a page count or deadline), use ONLY the latest decision for confirmed deliverables/brief sections, and record the reversal in mindChanges.
- Every "confirmed" or "unclear" requirement MUST include a quote that is an exact, contiguous substring of the client's text (copy characters exactly, keep it short: 2-12 words).
- "confirmed" = the client stated it clearly. "unclear" = the client mentioned it with vague or subjective wording (e.g. "modern", "quickly", "simple", "maybe", "thoda modern"). "missing" = an essential decision for this kind of project that the client never mentioned (quote must be empty).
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
  } catch {
    return Response.json({ error: 'Invalid request. Paste up to 12,000 characters or attach one supported file.' }, { status: 400 })
  }

  const text = body.text.trim()
  const file = body.file ? { ...body.file, mediaType: normalizeMediaType(body.file.mediaType) } : null
  if (!text && !file) {
    return Response.json({ error: 'Paste a client message or attach a file first.' }, { status: 400 })
  }

  const content: Array<{ type: 'text'; text: string } | { type: 'file'; mediaType: string; data: string }> = []
  if (text) {
    content.push({ type: 'text', text: `CLIENT MESSAGE (pasted text):\n<<<\n${text}\n>>>` })
  }
  if (file) {
    content.push({
      type: 'text',
      text: 'The client message is also attached. Transcribe its words verbatim into sourceText, then quote from that transcription.',
    })
    content.push({ type: 'file', mediaType: file.mediaType, data: file.data })
  }

  async function runModel(modelId: string) {
    return generateText({
      model: modelId,
      system: SYSTEM,
      output: Output.object({ schema: analysisSchema }),
      messages: [{ role: 'user', content }],
    })
  }

  try {
    let output: z.infer<typeof analysisSchema>
    try {
      ;({ output } = await runModel(MODEL))
    } catch (primaryErr) {
      const hasAiCreds = Boolean(process.env.AI_GATEWAY_API_KEY || process.env.VERCEL_OIDC_TOKEN || process.env.GOOGLE_GENERATIVE_AI_API_KEY)
      if (hasAiCreds && MODEL === 'google/gemini-3.5-flash') {
        ;({ output } = await runModel('google/gemini-2.5-flash'))
      } else {
        throw primaryErr
      }
    }

    const transcript = file ? output.sourceText.trim() : ''
    const sourceText = [text, transcript].filter(Boolean).join('\n\n— From attachment —\n\n')

    const verify = (quote: string) => (quote ? findQuote(sourceText, quote) : null)

    const requirements = output.requirements.map((r) => {
      if (r.status === 'missing') return { id: id(), ...r, quote: '' }
      const match = verify(r.quote)
      if (match) return { id: id(), ...r, quote: match.text }
      return { id: id(), ...r, status: 'unclear' as const, quote: '', unverified: true }
    })

    const rawSections = SECTION_KEYS.map(([key, label]) => ({
      key,
      label,
      value: output.brief[key]?.trim() || TBC,
    }))

    const result: BriefResult = {
      sourceText,
      projectTitle: output.projectTitle,
      projectType: output.projectType,
      requirements,
      assumptions: output.assumptions.map((a) => ({ id: id(), ...a })),
      risks: output.risks.map((r) => ({ id: id(), ...r, quote: verify(r.quote)?.text ?? '' })),
      sections: verifyBriefSections(rawSections, sourceText),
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
      mindChanges: (output.mindChanges ?? []).map((m) => ({
        id: id(),
        earlier: m.earlier,
        updated: m.updated,
        quote: verify(m.quote)?.text ?? m.quote,
      })),
      hasTranscript: Boolean(file),
      elapsedMs: Date.now() - started,
      engine: 'ai',
    }

    return Response.json(result)
  } catch (error) {
    console.error('[brief] AI generation failed, using rule-based audit', error instanceof Error ? error.message : error)

    if (file?.mediaType === 'application/pdf') {
      const pdfText = extractPdfText(file.data)
      const combined = [text, pdfText].filter(Boolean).join('\n\n— From PDF —\n\n')
      if (combined) {
        return Response.json({ ...rulesAudit(combined, started), hasTranscript: true, engine: 'rules' } satisfies BriefResult)
      }
      return Response.json(
        {
          code: 'AI_UNAVAILABLE_FOR_SCANNED_PDF',
          error: 'This PDF appears to be scanned images with no selectable text, and the AI model is unavailable right now. Paste the message as text or upload a screenshot instead.',
        },
        { status: 503 },
      )
    }

    if (!text) {
      if (file?.mediaType.startsWith('image/')) {
        return Response.json(
          {
            code: 'AI_UNAVAILABLE_FOR_IMAGE',
            error: 'Reading screenshots on the server needs the AI model, which is unavailable right now.',
          },
          { status: 503 },
        )
      }
      return Response.json(
        { error: 'Reading this attachment needs the AI model, which is unavailable right now. Paste the message as text (or enable browser speech recognition while recording).' },
        { status: 503 },
      )
    }
    return Response.json({ ...rulesAudit(text, started), hasTranscript: Boolean(file), engine: 'rules' } satisfies BriefResult)
  }
}
