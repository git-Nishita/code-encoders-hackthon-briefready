import { findQuote } from './quotes'
import { verifyBriefSections } from './verify-brief'
import { TBC, type BriefResult, type Deliverable } from './brief-types'

export interface AppliedField {
  key: string
  label: string
  value: string
  quote: string
}

export interface SkippedEdit {
  key: string
  label: string
  suggestedValue: string
  quote: string
}

export interface ApplyReplyOutput {
  updatedResult: BriefResult
  appliedFields: AppliedField[]
  skippedEdits: SkippedEdit[]
  answeredQuestionIds: string[]
  engine: 'ai' | 'rules'
}

export interface ReplyCandidate {
  key: string
  value: string
  quote: string
  topicKeywords: string[]
}

export function extractReplyCandidatesRules(reply: string): {
  sectionCandidates: ReplyCandidate[]
  newDeliverables: { item: string; quote: string }[]
} {
  const sectionCandidates: ReplyCandidate[] = []
  const newDeliverables: { item: string; quote: string }[] = []

  const sentences = reply
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean)

  const timelineMatch = reply.match(
    /(?:deadline|launch|live|ready|date|by|before|tak|weeks?|days?|months?)[^.!?\n]*?(?:\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b|\b(?:monday|tuesday|wednesday|thursday|friday)\b|\bin \d+ (?:days|weeks|months)\b)[^.!?\n]*/i,
  )
  if (timelineMatch) {
    const q = findQuote(reply, timelineMatch[0])?.text ?? timelineMatch[0]
    sectionCandidates.push({ key: 'timeline', value: q, quote: q, topicKeywords: ['date', 'time', 'deadline', 'launch', 'when', 'schedule'] })
  }

  const budgetMatch = reply.match(
    /(?:budget|around|about|range|price|cost|spend|under|max|up to)?[^.!?\n]*?(?:(?:\$|₹|£|€)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKlL])?|\b(?:rs\.?|inr|usd)\s?\d[\d,]*(?:\s?(?:k|hazar|lakh))?|\b\d+(?:\.\d+)?\s?(?:k|hazar|lakh)\b)[^.!?\n]*/i,
  )
  if (budgetMatch) {
    const q = findQuote(reply, budgetMatch[0])?.text ?? budgetMatch[0]
    sectionCandidates.push({ key: 'budget', value: q, quote: q, topicKeywords: ['budget', 'price', 'cost', 'range', 'spend'] })
  }

  const contentSentence = sentences.find((s) =>
    /\b(copy|copywriting|text|content|images|photos|photography|assets|brand assets|hum denge|aap likh|we(?:'ll| will) provide|you write)\b/i.test(s),
  )
  if (contentSentence) {
    const q = findQuote(reply, contentSentence)?.text ?? contentSentence
    sectionCandidates.push({ key: 'content', value: q, quote: q, topicKeywords: ['content', 'text', 'images', 'photos', 'copy'] })
  }

  const approvalsSentence = sentences.find((s) =>
    /\b(approv|sign[- ]?off|revisions?|rounds?|iterations?|feedback|sir|founder|director|manager|denge)\b/i.test(s),
  )
  if (approvalsSentence) {
    const q = findQuote(reply, approvalsSentence)?.text ?? approvalsSentence
    sectionCandidates.push({ key: 'approvals', value: q, quote: q, topicKeywords: ['sign-off', 'approve', 'approval', 'revision', 'rounds', 'feedback'] })
  }

  const scopeSentence = sentences.find((s) =>
    /\b(pages?|screens?|home|about|pricing|contact|blog|faq|dashboard|login|checkout|features?)\b/i.test(s) &&
    (/\d+\s+(?:pages?|screens?)/i.test(s) || /[:,]/.test(s) || /\b(?:include|only|list|need)\b/i.test(s)),
  )
  if (scopeSentence) {
    const q = findQuote(reply, scopeSentence)?.text ?? scopeSentence
    sectionCandidates.push({ key: 'scope', value: q, quote: q, topicKeywords: ['pages', 'screens', 'list', 'scope', 'features'] })
    const pageListMatch = scopeSentence.match(/\b(home|about|pricing|contact|blog|faq|services|features|dashboard|gallery|menu|booking)\b/gi)
    if (pageListMatch) {
      for (const p of new Set(pageListMatch.map((x) => x.charAt(0).toUpperCase() + x.slice(1).toLowerCase()))) {
        newDeliverables.push({ item: `${p} page`, quote: q })
      }
    }
  }

  const goalsSentence = sentences.find((s) =>
    /\b(look like|reference|inspiration|example|websites?|brands?|goal|conversion|signups?|leads?|style)\b/i.test(s) ||
    /https?:\/\/|www\./i.test(s),
  )
  if (goalsSentence) {
    const q = findQuote(reply, goalsSentence)?.text ?? goalsSentence
    sectionCandidates.push({ key: 'goals', value: q, quote: q, topicKeywords: ['look', 'style', 'websites', 'brands', 'goal', 'modern'] })
  }

  return { sectionCandidates, newDeliverables }
}

export function applyCandidatesToBrief(
  result: BriefResult,
  reply: string,
  editedKeys: string[],
  sectionCandidates: ReplyCandidate[],
  newDeliverables: { item: string; quote: string }[],
  engine: 'ai' | 'rules',
): ApplyReplyOutput {
  const editedSet = new Set(editedKeys)
  for (const s of result.sections) {
    if (s.edited) editedSet.add(s.key)
  }

  const mergedSource = result.sourceText.includes(reply.trim())
    ? result.sourceText
    : `${result.sourceText}\n\n— Client reply —\n\n${reply.trim()}`

  const appliedFields: AppliedField[] = []
  const skippedEdits: SkippedEdit[] = []
  const answeredTopics = new Set<string>()

  const updatedSections = result.sections.map((section) => {
    const candidate = sectionCandidates.find((c) => c.key === section.key)
    if (!candidate) return section

    const verifiedQuote = findQuote(mergedSource, candidate.quote)?.text ?? candidate.quote
    for (const kw of candidate.topicKeywords) answeredTopics.add(kw)

    if (editedSet.has(section.key)) {
      skippedEdits.push({
        key: section.key,
        label: section.label,
        suggestedValue: candidate.value,
        quote: verifiedQuote,
      })
      return section
    }

    const prev = section.value.trim()
    const shouldReplace =
      !prev ||
      prev === TBC ||
      /\(to be confirmed\)/i.test(prev) ||
      section.key !== 'scope'

    const nextValue = shouldReplace ? candidate.value : `${prev}\n• ${candidate.value}`
    appliedFields.push({
      key: section.key,
      label: section.label,
      value: nextValue,
      quote: verifiedQuote,
    })
    return { ...section, value: nextValue }
  })

  const sectionKeyToTopic: Record<string, string[]> = {
    timeline: ['deadline', 'timeline'],
    budget: ['budget'],
    content: ['content ownership', 'content'],
    approvals: ['sign-off', 'revisions', 'approvals'],
    scope: ['page count', 'quantity', 'scope boundary'],
    goals: ['visual style', 'goals'],
  }

  const updatedRequirements = result.requirements.map((req) => {
    if (req.status === 'confirmed') return req
    const topicLower = req.topic.toLowerCase()
    const matchedCandidate = sectionCandidates.find((c) => {
      const mapped = sectionKeyToTopic[c.key] ?? []
      return mapped.some((t) => topicLower.includes(t)) || c.topicKeywords.some((k) => topicLower.includes(k))
    })
    if (!matchedCandidate) return req
    const verifiedQuote = findQuote(mergedSource, matchedCandidate.quote)?.text ?? ''
    if (!verifiedQuote) return req
    return {
      ...req,
      status: 'confirmed' as const,
      statement: `Clarified in client reply: ${matchedCandidate.value}`,
      quote: verifiedQuote,
      unverified: false,
    }
  })

  const updatedDeliverables: Deliverable[] = [...result.deliverables]
  for (const nd of newDeliverables) {
    const exists = updatedDeliverables.some((d) => d.item.toLowerCase() === nd.item.toLowerCase())
    if (!exists) {
      const q = findQuote(mergedSource, nd.quote)?.text ?? ''
      updatedDeliverables.push({
        id: crypto.randomUUID(),
        item: nd.item,
        status: q ? 'confirmed' : 'to_be_confirmed',
        quote: q,
        done: false,
      })
    }
  }
  // Upgrade matching TBC deliverables (like Content ownership) if answered
  for (let i = 0; i < updatedDeliverables.length; i++) {
    const d = updatedDeliverables[i]
    if (d.status !== 'to_be_confirmed') continue
    if (d.item === 'Content ownership') {
      const c = sectionCandidates.find((x) => x.key === 'content')
      if (c) {
        const q = findQuote(mergedSource, c.quote)?.text ?? c.quote
        updatedDeliverables[i] = { ...d, status: 'confirmed', quote: q }
      }
    }
  }

  const answeredQuestionIds: string[] = []
  const updatedQuestions = result.questions.map((q) => {
    const qLower = q.question.toLowerCase()
    const isAnswered = Array.from(answeredTopics).some((kw) => qLower.includes(kw))
    if (isAnswered) answeredQuestionIds.push(q.id)
    return isAnswered ? { ...q, answered: true } : q
  })

  const verifiedSections = verifyBriefSections(updatedSections, mergedSource)

  return {
    updatedResult: {
      ...result,
      sourceText: mergedSource,
      sections: verifiedSections,
      requirements: updatedRequirements,
      deliverables: updatedDeliverables,
      questions: updatedQuestions,
    },
    appliedFields,
    skippedEdits,
    answeredQuestionIds,
    engine,
  }
}
