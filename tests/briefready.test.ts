import assert from 'node:assert/strict'
import test from 'node:test'
import { deflateSync } from 'node:zlib'
import { applyCandidatesToBrief, extractReplyCandidatesRules } from '../lib/apply-reply'
import { extractPdfText } from '../lib/extract-pdf-text'
import { buildBriefPdfBytes, fromBriefResultToPdfInput } from '../lib/pdf-export'
import { findQuote } from '../lib/quotes'
import { rulesAudit } from '../lib/rules-audit'
import { SAMPLES } from '../lib/samples'
import { verifyBriefSections } from '../lib/verify-brief'

test('audits all sample threads including messy Hinglish chat & mind changes', () => {
  const report: Array<{ sample: string; confirmed: number; unclear: number; missing: number; mindChanges: number }> = []

  for (const sample of SAMPLES) {
    const res = rulesAudit(sample.text, Date.now())
    assert.ok(res.requirements.length > 0, `${sample.label} should produce requirements`)
    assert.ok(res.sections.length === 7, `${sample.label} should have 7 brief sections`)

    for (const req of res.requirements) {
      if (req.status !== 'missing' && req.quote) {
        assert.ok(findQuote(res.sourceText, req.quote), `${sample.label} quote not found: ${req.quote}`)
      }
    }

    report.push({
      sample: sample.label,
      confirmed: res.requirements.filter((r) => r.status === 'confirmed').length,
      unclear: res.requirements.filter((r) => r.status === 'unclear').length,
      missing: res.requirements.filter((r) => r.status === 'missing').length,
      mindChanges: res.mindChanges?.length ?? 0,
    })
  }

  const hinglish = rulesAudit(SAMPLES[3].text, Date.now())
  assert.ok(
    !hinglish.deliverables.some((d) => d.item === 'Blog'),
    'Cancelled blog ("blog hata do") must not remain in confirmed deliverables',
  )
  assert.ok(
    hinglish.deliverables.some((d) => d.item === 'Table booking form'),
    'Replacement feature ("table booking form") should be in deliverables',
  )
  assert.ok((hinglish.mindChanges?.length ?? 0) >= 2, 'Should detect both blog removal and 5->6 page count reversal')
  assert.ok(
    hinglish.requirements.some((r) => r.status === 'confirmed' && r.topic === 'Budget' && /35 hazar/i.test(r.quote)),
    'Should confirm Hinglish budget "35 hazar"',
  )
  assert.ok(
    hinglish.requirements.some((r) => r.status === 'confirmed' && r.topic === 'Deadline' && /20 March/i.test(r.quote)),
    'Should confirm Hinglish deadline "20 March"',
  )
  assert.ok(
    hinglish.requirements.some((r) => r.status === 'confirmed' && r.topic === 'Sign-off' && /Rahul sir/i.test(r.quote)),
    'Should confirm Hinglish approval owner "Rahul sir"',
  )

  console.info('Sample thread audit report:', JSON.stringify(report))
})

test('verifyBriefSections flags unsupported lines while passing verified facts', () => {
  const source = 'We need a 5 page website redesigned by 20 March with a pricing page.'
  const checked = verifyBriefSections(
    [
      { key: 'scope', label: 'Scope & features', value: '• Website redesign\n• Pricing page\n• Shopify checkout integration for $12,000' },
      { key: 'timeline', label: 'Timeline', value: '20 March' },
      { key: 'budget', label: 'Budget', value: 'To be confirmed' },
    ],
    source,
  )

  assert.equal(checked[0].unsupportedLines?.length, 1)
  assert.match(checked[0].unsupportedLines?.[0] ?? '', /Shopify checkout/i)
  assert.equal(checked[1].unsupportedLines?.length, 0)
  assert.equal(checked[2].unsupportedLines?.length, 0)
})

test('applyCandidatesToBrief updates matching fields without overwriting manual edits', () => {
  const initial = rulesAudit(SAMPLES[0].text, Date.now())
  // Simulate freelancer manually editing the timeline section
  initial.sections = initial.sections.map((s) =>
    s.key === 'timeline' ? { ...s, value: 'Target end of April (manually confirmed on call)', edited: true } : s,
  )

  const reply = 'Our budget is around ₹60,000, launch date is 15 April, and Priya will give final sign-off with 2 revisions.'
  const { sectionCandidates, newDeliverables } = extractReplyCandidatesRules(reply)
  const applied = applyCandidatesToBrief(initial, reply, ['timeline'], sectionCandidates, newDeliverables, 'rules')

  const updatedTimeline = applied.updatedResult.sections.find((s) => s.key === 'timeline')
  const updatedBudget = applied.updatedResult.sections.find((s) => s.key === 'budget')
  const updatedApprovals = applied.updatedResult.sections.find((s) => s.key === 'approvals')

  assert.equal(updatedTimeline?.value, 'Target end of April (manually confirmed on call)', 'Manual edit must not be overwritten')
  assert.ok(applied.skippedEdits.some((s) => s.key === 'timeline'), 'Edited section should be reported in skippedEdits')
  assert.match(updatedBudget?.value ?? '', /60,000/, 'Budget should be updated from client reply')
  assert.match(updatedApprovals?.value ?? '', /Priya/i, 'Approvals should be updated from client reply')
})

test('buildBriefPdfBytes creates a valid PDF matching the brief and approval status', () => {
  const brief = rulesAudit(SAMPLES[0].text, Date.now())
  const pdfInput = fromBriefResultToPdfInput(
    brief,
    { studio: 'Techtonic Studio', email: 'hello@techtonic.dev', accent: '#9a4a2c', terms: '2 rounds included.' },
    {
      id: 'BR-TEST99',
      briefTitle: brief.projectTitle,
      studio: 'Techtonic Studio',
      email: 'hello@techtonic.dev',
      clientName: 'Ananya',
      status: 'approved',
      approvedAt: '2026-12-18T10:00:00.000Z',
      deliverablesCount: brief.deliverables.length,
    },
  )
  const bytes = buildBriefPdfBytes(pdfInput)
  const text = new TextDecoder().decode(bytes)
  assert.ok(text.startsWith('%PDF-1.4\n'))
  assert.ok(text.includes('%%EOF'))
  assert.ok(text.includes(brief.projectTitle))
  assert.ok(text.includes('BR-TEST99'))
  assert.ok(text.includes('Ananya'))

  // Also verify our PDF extractor can round-trip text from generated PDFs
  const extracted = extractPdfText(Buffer.from(bytes).toString('base64'))
  assert.ok(extracted.includes(brief.projectTitle), 'extractPdfText should extract text from uncompressed PDFs')
})

test('extractPdfText decodes FlateDecode compressed PDF streams', () => {
  const contentStream = 'BT /F1 12 Tf 72 720 Td (We need a modern 6 page website by 25 May) Tj 0 -18 Td [(Budget is Rs. 45,000)] TJ ET'
  const compressed = deflateSync(Buffer.from(contentStream, 'latin1'))
  const pdf = Buffer.concat([
    Buffer.from(`%PDF-1.4\n1 0 obj\n<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`, 'latin1'),
    compressed,
    Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1'),
  ])
  const extracted = extractPdfText(pdf.toString('base64'))
  assert.match(extracted, /modern 6 page website/i)
  assert.match(extracted, /45,000/)
})
