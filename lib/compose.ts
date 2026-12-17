import type { BriefResult, Branding } from './brief-types'

export function composeBrief(r: BriefResult, b: Branding) {
  const lines: string[] = []
  lines.push(`# Project brief — ${r.projectTitle}`)
  if (b.studio.trim()) lines.push(`Prepared by ${b.studio.trim()}${b.email.trim() ? ` · ${b.email.trim()}` : ''}`)
  lines.push('Status: DRAFT — items marked "To be confirmed" need your answer.')
  lines.push('')
  for (const s of r.sections) {
    lines.push(`## ${s.label}`)
    lines.push(s.value.trim() || 'To be confirmed')
    lines.push('')
  }
  lines.push('## Deliverables')
  for (const d of r.deliverables) {
    lines.push(`[${d.done ? 'x' : ' '}] ${d.item}${d.status === 'to_be_confirmed' ? ' (to be confirmed)' : ''}`)
  }
  lines.push('')
  const missing = r.requirements.filter((q) => q.status !== 'confirmed')
  if (missing.length && !r.sections.some((section) => section.key === 'missing')) {
    lines.push('## Still open')
    for (const m of missing) lines.push(`• ${m.topic}: ${m.statement}`)
    lines.push('')
  }
  if (b.terms.trim()) {
    lines.push('TERMS')
    lines.push(b.terms.trim())
    lines.push('')
  }
  lines.push('ORIGINAL REQUEST')
  lines.push(r.sourceText.split('\n').map((l) => `> ${l}`).join('\n'))
  return lines.join('\n').trim()
}

export function composeQuestions(r: BriefResult, b: Branding) {
  const intro = 'Hi there,\n\nThanks for reaching out — I’d love to help. Before I put a quote together, could you help me with a few quick questions?\n'
  const qs = r.questions.map((q, i) => `${i + 1}. ${q.question}`).join('\n')
  const sign = b.studio.trim() ? `\n\nThanks,\n${b.studio.trim()}` : '\n\nThanks!'
  return `${intro}\n${qs}${sign}`
}

export function composeAll(r: BriefResult, b: Branding) {
  return `${composeQuestions(r, b)}\n\n————————————\n\n${composeBrief(r, b)}`
}

const MAILTO_LIMIT = 1800

export function emailLinks(to: string, subject: string, body: string) {
  const trimmed = body.length > MAILTO_LIMIT ? `${body.slice(0, MAILTO_LIMIT)}\n\n[…trimmed — paste the full brief from BriefReady]` : body
  const s = encodeURIComponent(subject)
  const bd = encodeURIComponent(trimmed)
  const t = encodeURIComponent(to.trim())
  return {
    trimmed: body.length > MAILTO_LIMIT,
    mailto: `mailto:${t}?subject=${s}&body=${bd}`,
    gmail: `https://mail.google.com/mail/?view=cm&fs=1&to=${t}&su=${s}&body=${bd}`,
    outlook: `https://outlook.office.com/mail/deeplink/compose?to=${t}&subject=${s}&body=${bd}`,
  }
}

export interface SharePayload {
  v: 1
  title: string
  sections: { label: string; value: string }[]
  deliverables: { item: string; tbc: boolean }[]
  questions: string[]
  original: string
  studio: string
  email: string
  accent: string
  terms: string
  createdAt: string
}

export function toSharePayload(r: BriefResult, b: Branding): SharePayload {
  return {
    v: 1,
    title: r.projectTitle,
    sections: r.sections.map((s) => ({ label: s.label, value: s.value })),
    deliverables: r.deliverables.map((d) => ({ item: d.item, tbc: d.status === 'to_be_confirmed' })),
    questions: r.questions.map((q) => q.question),
    original: r.sourceText,
    studio: b.studio,
    email: b.email,
    accent: b.accent,
    terms: b.terms,
    createdAt: new Date().toISOString(),
  }
}

function toBase64Url(bytes: Uint8Array) {
  let bin = ''
  bytes.forEach((b) => (bin += String.fromCharCode(b)))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream)
  return new Uint8Array(await new Response(out).arrayBuffer())
}

export async function encodeShare(payload: SharePayload) {
  const raw = new TextEncoder().encode(JSON.stringify(payload))
  return toBase64Url(await pipe(raw, new CompressionStream('deflate-raw')))
}

export async function decodeShare(hash: string): Promise<SharePayload | null> {
  try {
    const bytes = await pipe(fromBase64Url(hash), new DecompressionStream('deflate-raw'))
    const data = JSON.parse(new TextDecoder().decode(bytes))
    if (data?.v !== 1 || !Array.isArray(data.sections)) return null
    return data as SharePayload
  } catch {
    return null
  }
}
