import { generateText, Output } from 'ai'
import { z } from 'zod'

export const maxDuration = 60
const MODEL = 'google/gemini-3.8-flash'

const requestSchema = z.object({
  brief: z.string().min(1).max(20000),
  request: z.string().trim().min(3).max(4000),
  studio: z.string().max(120).optional(),
})

const verdictSchema = z.object({
  verdict: z.enum(['in_scope', 'out_of_scope', 'needs_discussion']),
  matched: z
    .string()
    .describe('The exact brief line or deliverable that covers this request, or empty if nothing covers it'),
  reasoning: z.string().describe('One or two plain sentences explaining the verdict'),
  reply: z
    .string()
    .describe('Short, warm, professional reply the freelancer can send the client. Under 90 words. No placeholders except the client name as "there".'),
})

export async function POST(req: Request) {
  let body: z.infer<typeof requestSchema>
  try {
    body = requestSchema.parse(await req.json())
  } catch {
    return Response.json({ error: 'Describe what the client is asking for (3–4,000 characters).' }, { status: 400 })
  }

  try {
    const { output } = await generateText({
      model: MODEL,
      system: `You guard project scope for freelancers. Compare a new client request against the agreed brief.
- "in_scope": the brief or a deliverable clearly covers it.
- "out_of_scope": it adds new work not in the brief. The reply should be friendly, say it's outside the agreed scope, and offer to quote it as an add-on.
- "needs_discussion": the brief is "To be confirmed" or vague on this point. The reply should ask one clarifying question.
Never claim the brief says something it does not. Sign off as ${body.studio?.trim() || 'the freelancer'} only if a name is given, otherwise no sign-off.`,
      output: Output.object({ schema: verdictSchema }),
      prompt: `AGREED BRIEF:\n<<<\n${body.brief}\n>>>\n\nNEW CLIENT REQUEST:\n<<<\n${body.request}\n>>>`,
    })
    return Response.json(output)
  } catch (error) {
    console.error('[change-request] AI failed, using keyword match', error instanceof Error ? error.message : error)
    return Response.json(keywordVerdict(body.brief, body.request, body.studio))
  }
}

const STOP = new Set('the a an and or to of for on in with we our you your can could please also add need want would like it is be this that some new more just maybe'.split(' '))

function keywordVerdict(brief: string, request: string, studio?: string) {
  const words = request.toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !STOP.has(w)) ?? []
  const lines = brief.split('\n').map((l) => l.trim()).filter((l) => l.length > 2 && !/^(#|=)/.test(l))
  let best = { line: '', score: 0 }
  for (const line of lines) {
    const lower = line.toLowerCase()
    const score = words.filter((w) => lower.includes(w.replace(/s$/, ''))).length
    if (score > best.score) best = { line, score }
  }
  const sign = studio?.trim() ? `\n\n— ${studio.trim()}` : ''
  const tbc = /to be confirmed/i.test(best.line)
  if (best.score >= 2 && !tbc) {
    return {
      verdict: 'in_scope' as const,
      matched: best.line,
      reasoning: 'This request shares key terms with an agreed line in the brief. Double-check the detail matches.',
      reply: `Hi there, thanks — that's covered in what we agreed, so I'll include it in the current work.${sign}`,
    }
  }
  if (best.score >= 1) {
    return {
      verdict: 'needs_discussion' as const,
      matched: best.line,
      reasoning: tbc ? 'The related brief line is still to be confirmed.' : 'Only a partial match was found in the brief.',
      reply: `Hi there, thanks for this. Before I start, could you tell me a bit more about exactly what you have in mind, so I can check how it fits the current scope?${sign}`,
    }
  }
  return {
    verdict: 'out_of_scope' as const,
    matched: '',
    reasoning: 'Nothing in the agreed brief mentions this work.',
    reply: `Hi there, happy to help with this. It's outside the scope we agreed, so I'll send a separate quote for it as an add-on — let me know if that works.${sign}`,
  }
}
