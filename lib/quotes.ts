function normalizeChar(ch: string) {
  if (/[\u2018\u2019\u201B\u2032]/.test(ch)) return "'"
  if (/[\u201C\u201D\u201F\u2033]/.test(ch)) return '"'
  if (/[\u2013\u2014]/.test(ch)) return '-'
  return ch.toLowerCase()
}

/**
 * Normalizes text (case, quotes, whitespace) while keeping a map back to the
 * original indices, so a fuzzy-whitespace match can be highlighted exactly.
 */
function normalizeWithMap(text: string) {
  let out = ''
  const map: number[] = []
  let lastWasSpace = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (/\s/.test(ch)) {
      if (lastWasSpace || out.length === 0) continue
      out += ' '
      map.push(i)
      lastWasSpace = true
    } else {
      out += normalizeChar(ch)
      map.push(i)
      lastWasSpace = false
    }
  }
  return { out, map }
}

function trimQuote(quote: string) {
  return quote
    .trim()
    .replace(/^["'\u201C\u2018]+|["'\u201D\u2019]+$/g, '')
    .replace(/^\.{3}|\.{3}$/g, '')
    .trim()
}

export interface QuoteMatch {
  start: number
  end: number
  text: string
}

export function findQuote(source: string, rawQuote: string): QuoteMatch | null {
  const quote = trimQuote(rawQuote)
  if (quote.length < 2) return null
  const src = normalizeWithMap(source)
  const q = normalizeWithMap(quote).out.trim()
  if (!q) return null
  const idx = src.out.indexOf(q)
  if (idx === -1) return null
  const start = src.map[idx]
  const end = src.map[idx + q.length - 1] + 1
  return { start, end, text: source.slice(start, end) }
}

export type HighlightKind = 'confirmed' | 'unclear' | 'risk'

export interface HighlightSpan {
  start: number
  end: number
  kind: HighlightKind
  label: string
  id?: string
}

export interface TextSegment {
  text: string
  kind?: HighlightKind
  label?: string
  id?: string
}

const PRIORITY: Record<HighlightKind, number> = { risk: 3, unclear: 2, confirmed: 1 }

export function segmentText(source: string, spans: HighlightSpan[]): TextSegment[] {
  if (!source) return []
  const owner: (HighlightSpan | null)[] = new Array(source.length).fill(null)
  for (const span of spans) {
    for (let i = span.start; i < span.end && i < source.length; i++) {
      const current = owner[i]
      if (!current || PRIORITY[span.kind] > PRIORITY[current.kind]) owner[i] = span
    }
  }
  const segments: TextSegment[] = []
  let buffer = ''
  let currentOwner: HighlightSpan | null = owner[0]
  for (let i = 0; i < source.length; i++) {
    if (owner[i] !== currentOwner) {
      segments.push({ text: buffer, kind: currentOwner?.kind, label: currentOwner?.label, id: currentOwner?.id })
      buffer = ''
      currentOwner = owner[i]
    }
    buffer += source[i]
  }
  segments.push({ text: buffer, kind: currentOwner?.kind, label: currentOwner?.label, id: currentOwner?.id })
  return segments
}
