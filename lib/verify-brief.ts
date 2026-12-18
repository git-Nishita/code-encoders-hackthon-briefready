import { TBC, type BriefSection } from './brief-types'
import { findQuote } from './quotes'

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'from', 'that', 'this', 'will', 'are', 'was', 'were',
  'have', 'has', 'had', 'been', 'being', 'about', 'into', 'onto', 'over', 'under',
  'only', 'confirmed', 'to', 'be', 'project', 'covering', 'client', 'asks', 'requested',
  'need', 'needs', 'needed', 'wants', 'want', 'should', 'could', 'would', 'their',
  'they', 'them', 'there', 'here', 'some', 'more', 'most', 'also', 'including',
  'included', 'based', 'around', 'roughly', 'approx', 'approximately', 'via', 'per',
])

const SYNONYMS: Record<string, string[]> = {
  redesign: ['redesign', 'redesigned', 'revamp', 'refresh'],
  website: ['website', 'site', 'web'],
  mobile: ['mobile', 'responsive', 'phone', 'android', 'ios'],
  pricing: ['pricing', 'price', 'quote', 'cost'],
  timeline: ['deadline', 'launch', 'date', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'january', 'february', 'diwali', 'weeks', 'days', 'months'],
  budget: ['budget', 'inr', 'usd', 'rs', 'hazar', 'lakh', 'k'],
  content: ['content', 'text', 'copy', 'copywriting', 'images', 'photos', 'likh'],
  approvals: ['approve', 'approval', 'sign-off', 'signoff', 'review', 'revisions', 'revision', 'sir', 'founder'],
  booking: ['booking', 'reservation', 'table'],
  branding: ['logo', 'brand', 'colours', 'colors', 'fonts', 'packaging'],
}

function normalizeTokens(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9₹$£€]+/g) ?? []).filter(
    (t) => t.length >= 2 && !STOP_WORDS.has(t),
  )
}

function isLineSupported(line: string, sourceLower: string, sourceTokens: Set<string>, sourceText: string): boolean {
  const trimmed = line.replace(/^[•\-*\s]+/, '').trim()
  if (!trimmed) return true
  if (trimmed.toLowerCase() === TBC.toLowerCase()) return true
  if (/\(to be confirmed\)/i.test(trimmed)) return true
  if (findQuote(sourceText, trimmed)) return true

  // Extract numbers/dates/currency explicitly mentioned in the brief line — every concrete number must appear in sourceText
  const numbers = trimmed.match(/\d+(?:[.,:/-]\d+)?/g) ?? []
  for (const num of numbers) {
    if (!sourceLower.includes(num.toLowerCase())) {
      return false
    }
  }

  const tokens = normalizeTokens(trimmed)
  if (tokens.length === 0) return true

  let matched = 0
  for (const token of tokens) {
    if (sourceTokens.has(token) || sourceLower.includes(token)) {
      matched++
      continue
    }
    const stem = token.replace(/(ing|ed|es|s)$/, '')
    if (stem.length >= 3 && sourceLower.includes(stem)) {
      matched++
      continue
    }
    const syns = SYNONYMS[token]
    if (syns && syns.some((s) => sourceLower.includes(s))) {
      matched++
    }
  }

  return matched / tokens.length >= 0.45
}

/**
 * Checks each line in every draft brief section against the source client text
 * and flags lines whose facts/numbers cannot be traced back to the source.
 */
export function verifyBriefSections(sections: BriefSection[], sourceText: string): BriefSection[] {
  const sourceLower = sourceText.toLowerCase()
  const sourceTokens = new Set(normalizeTokens(sourceText))

  return sections.map((section) => {
    if (section.edited) {
      return { ...section, unsupportedLines: [] }
    }
    const lines = section.value
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)

    const unsupportedLines = lines.filter((line) => !isLineSupported(line, sourceLower, sourceTokens, sourceText))
    return {
      ...section,
      unsupportedLines,
    }
  })
}
