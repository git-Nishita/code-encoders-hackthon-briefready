import type { ApprovalRecord, Branding, BriefResult } from './brief-types'
import type { SharePayload } from './compose'

function pdfSafeText(input: string): string {
  return input
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2022/g, '-')
    .replace(/\u20B9/g, 'Rs. ')
    .replace(/\u2192/g, '->')
    .replace(/[^\x09\x0A\x0D\x20-\x7E]/g, ' ')
}

function escapePdfLiteral(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function hexToRgbUnit(hex: string): [number, number, number] {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return [0.604, 0.29, 0.173]
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [0.604, 0.29, 0.173]
  return [Number((r / 255).toFixed(3)), Number((g / 255).toFixed(3)), Number((b / 255).toFixed(3))]
}

function wrapText(text: string, maxChars: number): string[] {
  const out: string[] = []
  for (const rawLine of pdfSafeText(text).split(/\r?\n/)) {
    const trimmed = rawLine.trimEnd()
    if (!trimmed) {
      out.push('')
      continue
    }
    const words = trimmed.split(/\s+/)
    let line = ''
    for (const word of words) {
      if (!line) {
        if (word.length <= maxChars) {
          line = word
        } else {
          for (let i = 0; i < word.length; i += maxChars) out.push(word.slice(i, i + maxChars))
        }
      } else if (line.length + 1 + word.length <= maxChars) {
        line += ` ${word}`
      } else {
        out.push(line)
        if (word.length <= maxChars) {
          line = word
        } else {
          for (let i = 0; i < word.length; i += maxChars) out.push(word.slice(i, i + maxChars))
          line = ''
        }
      }
    }
    if (line) out.push(line)
  }
  return out
}

export interface PdfInput {
  title: string
  studio: string
  email: string
  accent: string
  terms: string
  sections: { label: string; value: string }[]
  deliverables: { item: string; done?: boolean; tbc: boolean }[]
  questions: string[]
  original: string
  approval?: ApprovalRecord | null
}

export function fromBriefResultToPdfInput(
  result: BriefResult,
  branding: Branding,
  approval?: ApprovalRecord | null,
): PdfInput {
  return {
    title: result.projectTitle,
    studio: branding.studio,
    email: branding.email,
    accent: branding.accent,
    terms: branding.terms,
    sections: result.sections.map((s) => ({ label: s.label, value: s.value })),
    deliverables: result.deliverables.map((d) => ({
      item: d.item,
      done: d.done,
      tbc: d.status === 'to_be_confirmed',
    })),
    questions: result.questions.map((q) => q.question),
    original: result.sourceText,
    approval,
  }
}

export function fromSharePayloadToPdfInput(
  payload: SharePayload,
  approval?: ApprovalRecord | null,
): PdfInput {
  return {
    title: payload.title,
    studio: payload.studio,
    email: payload.email,
    accent: payload.accent,
    terms: payload.terms,
    sections: payload.sections,
    deliverables: payload.deliverables.map((d) => ({ item: d.item, tbc: d.tbc })),
    questions: payload.questions,
    original: payload.original,
    approval,
  }
}

type FontKey = 'F1' | 'F2' | 'F3' // F1=Helvetica, F2=Helvetica-Bold, F3=Helvetica-Oblique

export function buildBriefPdfBytes(input: PdfInput): Uint8Array {
  const pageWidth = 595
  const pageHeight = 842
  const margin = 48
  const maxWidthPt = pageWidth - margin * 2
  const [ar, ag, ab] = hexToRgbUnit(input.accent)

  const pages: string[][] = [[]]
  let y = pageHeight - 46

  const pushCmd = (cmd: string) => {
    pages[pages.length - 1].push(cmd)
  }

  const newPage = () => {
    pages.push([])
    y = pageHeight - margin
  }

  const ensureSpace = (needed: number) => {
    if (y - needed < margin) newPage()
  }

  const drawRule = () => {
    ensureSpace(18)
    pushCmd(`0.871 0.835 0.792 RG 0.7 w ${margin} ${y} m ${pageWidth - margin} ${y} l S`)
    y -= 16
  }

  const writeWrapped = (
    text: string,
    size: number,
    font: FontKey,
    color: [number, number, number],
    indent = 0,
  ) => {
    const avgCharWidth = size * 0.51
    const maxChars = Math.max(20, Math.floor((maxWidthPt - indent) / avgCharWidth))
    const lines = wrapText(text, maxChars)
    const lineHeight = size * 1.42
    for (const line of lines) {
      ensureSpace(lineHeight)
      pushCmd(
        `BT /${font} ${size} Tf ${color[0]} ${color[1]} ${color[2]} rg 1 0 0 1 ${margin + indent} ${y.toFixed(2)} Tm (${escapePdfLiteral(line)}) Tj ET`,
      )
      y -= lineHeight
    }
  }

  // Top accent bar
  pushCmd(`${ar} ${ag} ${ab} rg 0 ${pageHeight - 8} ${pageWidth} 8 re f`)

  const metaParts = ['PROJECT BRIEF']
  if (input.studio.trim()) metaParts.push(input.studio.trim())
  if (input.email.trim()) metaParts.push(input.email.trim())
  writeWrapped(metaParts.join('  |  '), 8.5, 'F2', [0.451, 0.412, 0.376])
  y -= 4

  writeWrapped(input.title || 'Project brief', 22, 'F2', [0.141, 0.114, 0.098])
  y -= 2

  const dateLine = `Generated ${new Date().toLocaleDateString('en-US', { dateStyle: 'medium' })}`
  writeWrapped(dateLine, 9.5, 'F1', [0.451, 0.412, 0.376])
  y -= 8

  if (input.approval) {
    ensureSpace(40)
    const boxY = y - 26
    pushCmd(`0.922 0.969 0.941 rg 0.086 0.514 0.294 RG 1 w ${margin} ${boxY} ${maxWidthPt} 30 re B`)
    const statusLabel = input.approval.status === 'approved' ? 'SCOPE APPROVED' : 'CHANGES REQUESTED'
    const stamp = new Date(input.approval.approvedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })
    const label = pdfSafeText(`${statusLabel} by ${input.approval.clientName} on ${stamp} (Ref: ${input.approval.id})`)
    pushCmd(`BT /F2 9.5 Tf 0.086 0.514 0.294 rg 1 0 0 1 ${margin + 10} ${boxY + 11} Tm (${escapePdfLiteral(label)}) Tj ET`)
    y = boxY - 14
  }

  drawRule()

  for (const section of input.sections) {
    ensureSpace(34)
    writeWrapped(section.label.toUpperCase(), 8.5, 'F2', [0.451, 0.412, 0.376])
    y -= 1
    const val = section.value.trim() || 'To be confirmed'
    const isTbc = val.toLowerCase() === 'to be confirmed'
    writeWrapped(val, 10.5, isTbc ? 'F3' : 'F1', isTbc ? [0.655, 0.42, 0.031] : [0.141, 0.114, 0.098])
    y -= 8
  }

  if (input.deliverables.length > 0) {
    drawRule()
    writeWrapped('DELIVERABLES', 9, 'F2', [0.451, 0.412, 0.376])
    y -= 3
    for (const d of input.deliverables) {
      const check = d.done ? '[x]' : '[ ]'
      const suffix = d.tbc ? ' (To be confirmed)' : ''
      writeWrapped(`${check}  ${d.item}${suffix}`, 10.5, 'F1', [0.141, 0.114, 0.098], 6)
      y -= 2
    }
    y -= 6
  }

  if (input.questions.length > 0) {
    drawRule()
    writeWrapped('OPEN QUESTIONS FOR CLIENT', 9, 'F2', [0.451, 0.412, 0.376])
    y -= 3
    input.questions.forEach((q, idx) => {
      writeWrapped(`${idx + 1}. ${q}`, 10, 'F1', [0.141, 0.114, 0.098], 6)
      y -= 2
    })
    y -= 6
  }

  if (input.terms.trim()) {
    drawRule()
    writeWrapped('TERMS', 9, 'F2', [0.451, 0.412, 0.376])
    y -= 3
    writeWrapped(input.terms.trim(), 9.5, 'F1', [0.333, 0.306, 0.282])
    y -= 6
  }

  if (input.original.trim()) {
    drawRule()
    writeWrapped('ORIGINAL CLIENT REQUEST', 9, 'F2', [0.451, 0.412, 0.376])
    y -= 3
    writeWrapped(input.original.trim(), 9, 'F3', [0.451, 0.412, 0.376])
  }

  // Build PDF 1.4 objects
  const objects: string[] = []
  // 1: Catalog, 2: Pages, 3: F1, 4: F2, 5: F3, then alternating Page + Content objects
  const pageObjNums: number[] = []
  const firstPageObjNum = 6
  for (let i = 0; i < pages.length; i++) {
    pageObjNums.push(firstPageObjNum + i * 2)
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
  objects.push(`2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`)
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n')
  objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n')
  objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>\nendobj\n')

  pages.forEach((cmds, idx) => {
    const pageNum = firstPageObjNum + idx * 2
    const contentNum = pageNum + 1
    const streamBody = cmds.join('\n')
    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj\n`,
    )
    objects.push(`${contentNum} 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`)
  })

  let pdf = '%PDF-1.4\n'
  const offsets: number[] = [0]
  for (const obj of objects) {
    offsets.push(pdf.length)
    pdf += obj
  }
  const xrefOffset = pdf.length
  pdf += `xref\n0 ${objects.length + 1}\n`
  pdf += '0000000000 65535 f \n'
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`

  return new TextEncoder().encode(pdf)
}

export function downloadBriefPdf(input: PdfInput): string {
  const bytes = buildBriefPdfBytes(input)
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const slug = (input.title || 'brief')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48)
  const filename = `briefready-${slug || 'brief'}.pdf`

  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return filename
}
