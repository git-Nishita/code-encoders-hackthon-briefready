import { generateText, Output } from 'ai'
import { z } from 'zod'
import { applyCandidatesToBrief, extractReplyCandidatesRules } from '@/lib/apply-reply'
import type { BriefResult } from '@/lib/brief-types'

export const maxDuration = 60

const MODEL = process.env.BRIEFREADY_MODEL ?? 'google/gemini-3.5-flash'

const requestSchema = z.object({
  brief: z.custom<BriefResult>((v) => Boolean(v && typeof v === 'object' && 'sections' in v)),
  reply: z.string().trim().min(2).max(12000),
  editedKeys: z.array(z.string()).default([]),
})

const replySchema = z.object({
  sectionUpdates: z
    .array(
      z.object({
        key: z.enum(['overview', 'goals', 'scope', 'timeline', 'budget', 'content', 'approvals']),
        value: z.string().describe('Updated concise factual text for this brief section based only on the reply.'),
        quote: z.string().describe('Exact substring from the client reply supporting this update.'),
        topicKeywords: z.array(z.string()).describe('2-4 lowercase keywords matching questions this answers'),
      }),
    )
    .describe('Only sections directly answered or clarified by the client reply.'),
  newDeliverables: z
    .array(
      z.object({
        item: z.string(),
        quote: z.string().describe('Exact substring from the client reply.'),
      }),
    )
    .describe('Any newly confirmed deliverables mentioned in the reply.'),
})

export async function POST(req: Request) {
  let body: z.infer<typeof requestSchema>
  try {
    body = requestSchema.parse(await req.json())
  } catch {
    return Response.json({ error: 'Paste a client reply (at least 2 characters).' }, { status: 400 })
  }

  const currentBriefSummary = body.brief.sections.map((s) => `${s.key} (${s.label}): ${s.value}`).join('\n')
  const openQuestions = body.brief.questions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')

  try {
    const { output } = await generateText({
      model: MODEL,
      system: `You update a draft project brief using a client's follow-up reply.
Rules:
- Only extract facts explicitly stated in the client's reply (in English or Hinglish/Hindi).
- Never invent deadlines, budgets, or features.
- Every update MUST include an exact substring quote copied from the client reply.
- Only include sections that the reply actually answers or clarifies.`,
      output: Output.object({ schema: replySchema }),
      prompt: `CURRENT BRIEF SECTIONS:\n${currentBriefSummary}\n\nQUESTIONS ASKED:\n${openQuestions}\n\nCLIENT REPLY:\n<<<\n${body.reply}\n>>>`,
    })

    const result = applyCandidatesToBrief(
      body.brief,
      body.reply,
      body.editedKeys,
      output.sectionUpdates,
      output.newDeliverables,
      'ai',
    )
    return Response.json(result)
  } catch (error) {
    console.error('[apply-reply] AI failed, using rule-based updater', error instanceof Error ? error.message : error)
    const { sectionCandidates, newDeliverables } = extractReplyCandidatesRules(body.reply)
    const result = applyCandidatesToBrief(
      body.brief,
      body.reply,
      body.editedKeys,
      sectionCandidates,
      newDeliverables,
      'rules',
    )
    return Response.json(result)
  }
}
