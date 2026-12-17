import { findQuote } from './quotes'
import { TBC, type BriefResult, type Requirement, type Risk, type Deliverable, type Question, type Assumption } from './brief-types'

type Topic = { topic: string; statement: (q: string) => string }

const VAGUE: Array<{ re: RegExp; topic: Topic }> = [
  {
    re: /\b(modern|clean|professional|premium|sleek|minimal(?:ist)?|elegant|fresh|bold|earthy|not boring|feels? like us|nice|beautiful|stylish|look(?:s)? good)\b(?:[ ,]+(?:and |but )?(?:modern|clean|professional|premium|earthy|not boring))*/gi,
    topic: { topic: 'Visual style', statement: (q) => `The style is described as "${q}" — taste words, not defined brand guidelines.` },
  },
  {
    re: /\b(quickly|asap|as soon as possible|soon|urgent(?:ly)?|fast turnaround|right away|before [A-Z][a-z]+|coming up)\b/gi,
    topic: { topic: 'Timeline', statement: (q) => `Timing is described as "${q}" but no actual date is given.` },
  },
  {
    re: /\b(maybe \d+(?: or \d+)? \w+|\d+ or \d+ \w+|a few \w+|some \w+ ideas|several \w+)\b/gi,
    topic: { topic: 'Quantity', statement: (q) => `The amount is approximate ("${q}") rather than fixed.` },
  },
  {
    re: /\b(flexible(?:-ish)?|reasonable|affordable|not too expensive|cheap)\b/gi,
    topic: { topic: 'Budget', statement: (q) => `Budget is described as "${q}" with no figure.` },
  },
  {
    re: /\b(something simple|simple to start|add stuff later|and so on|etc\.?|and more|eventually|probably|if that's something you do)\b/gi,
    topic: { topic: 'Scope boundary', statement: (q) => `"${q}" leaves the edge of the scope open.` },
  },
]

const FEATURES: Array<{ re: RegExp; item: string }> = [
  { re: /\bwebsite redesign(?:ed)?|website redesigned|redesign(?:ed)? (?:our |the )?website/i, item: 'Website redesign' },
  { re: /\b(?:new |a )?website\b/i, item: 'Website' },
  { re: /\b(?:mobile )?app like [\w ]+?(?= but| for|[.,])/i, item: 'App' },
  { re: /\bpricing page\b/i, item: 'Pricing page' },
  { re: /\bwork(?:s)? well on mobile|mobile[- ]friendly|responsive\b/i, item: 'Mobile-friendly layout' },
  { re: /\blogins?\b|\bsign[- ]?up\b|\baccounts\b/i, item: 'User login' },
  { re: /\blistings?\b/i, item: 'Listings' },
  { re: /\bpayments?\b|\bcheckout\b/i, item: 'Payments' },
  { re: /\breviews?\b/i, item: 'Reviews' },
  { re: /\bandroid\b/i, item: 'Android app' },
  { re: /\bios\b|\biphone\b/i, item: 'iOS app' },
  { re: /\blogo\b/i, item: 'Logo' },
  { re: /\bcolou?rs and fonts\b|\bbrand guidelines\b/i, item: 'Colour and type system' },
  { re: /\bpackaging design for \d+ [\w ]+?(?=\.|,| I )|packaging\b/i, item: 'Packaging design' },
  { re: /\binstagram templates?\b/i, item: 'Instagram templates' },
  { re: /\bblog\b/i, item: 'Blog' },
  { re: /\bcontact form\b/i, item: 'Contact form' },
  { re: /\bfigma file\b/i, item: 'Existing Figma file (reference)' },
]

const MISSING: Array<{ test: RegExp; topic: string; statement: string; question: string; reason: string; relevant?: RegExp }> = [
  {
    test: /\b(\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{1,2}\/\d{1,2}|by (monday|tuesday|wednesday|thursday|friday|end of)|in \d+ (days|weeks|months)|deadline (is|of))/i,
    topic: 'Deadline',
    statement: 'A specific completion date is not provided.',
    question: 'What is the exact date this needs to be live, and is that date fixed or flexible?',
    reason: 'Sets the schedule and whether rush pricing applies.',
  },
  {
    test: /(\$|₹|£|€|rs\.?\s?\d|\binr\b|\busd\b|\d+\s?k\b|budget (is|of) (around |about )?\d)/i,
    topic: 'Budget',
    statement: 'There is no defined budget range.',
    question: 'Do you have a budget range in mind for this project?',
    reason: 'Determines what scope is realistic.',
  },
  {
    test: /\b(copy|copywriting|content|text|images|photos|photography|write the)\b/i,
    topic: 'Content ownership',
    statement: 'Who supplies the written content and images is not stated.',
    question: 'Will you provide the final text and images, or should content creation be part of this project?',
    reason: 'Content creation can double the effort.',
  },
  {
    test: /\b(approve|approval|sign[- ]off|decision|decides|final say|stakeholder)/i,
    topic: 'Sign-off',
    statement: 'The person responsible for final approval is not specified.',
    question: 'Who will give final sign-off, and will anyone else review the work?',
    reason: 'Avoids late feedback from new reviewers.',
  },
  {
    test: /\b(revision|rounds?|iterations?|changes included)\b/i,
    topic: 'Revisions',
    statement: 'The number of included revision rounds is not mentioned.',
    question: 'How many rounds of revisions would you expect, and how quickly can you give feedback?',
    reason: 'Unlimited revisions are the most common overrun.',
  },
  {
    test: /\b(hosting|domain|server|deploy|maintenance|support after)\b/i,
    topic: 'Hosting & maintenance',
    statement: 'Hosting, domain and ongoing maintenance are not mentioned.',
    question: 'Who will host the site after launch, and do you need ongoing maintenance?',
    reason: 'Affects setup work and recurring costs.',
    relevant: /\b(website|site|app|platform|web)\b/i,
  },
  {
    test: /\b\d+\s+(pages?|screens?)\b/i,
    topic: 'Page count',
    statement: 'The exact number of pages or screens is not fixed.',
    question: 'Which pages or screens are needed? A simple list is perfect.',
    reason: 'Page count drives the estimate.',
    relevant: /\b(website|site|pages?|app)\b/i,
  },
]

function detectType(text: string) {
  if (/\b(logo|brand|packaging|identity)\b/i.test(text)) return 'Branding'
  if (/\b(app|android|ios|marketplace|platform)\b/i.test(text)) return 'App'
  if (/\b(website|site|landing page|web)\b/i.test(text)) return 'Website'
  return 'Project'
}

export function rulesAudit(sourceText: string, started: number): BriefResult {
  const id = () => crypto.randomUUID()
  const requirements: Requirement[] = []
  const risks: Risk[] = []
  const deliverables: Deliverable[] = []
  const questions: Question[] = []
  const seenQuotes = new Set<string>()
  const projectType = detectType(sourceText)

  for (const f of FEATURES) {
    const m = sourceText.match(f.re)
    if (!m) continue
    if (deliverables.some((d) => d.item === f.item || (f.item === 'Website' && d.item === 'Website redesign'))) continue
    const match = findQuote(sourceText, m[0])
    if (!match) continue
    if (!f.item.includes('(reference)')) deliverables.push({ id: id(), item: f.item, status: 'confirmed', quote: match.text, done: false })
    requirements.push({ id: id(), status: 'confirmed', topic: f.item, statement: `The client asks for: ${f.item.toLowerCase()}.`, quote: match.text })
    seenQuotes.add(match.text.toLowerCase())
  }

  const unclearTopics = new Set<string>()
  for (const v of VAGUE) {
    for (const m of sourceText.matchAll(v.re)) {
      const match = findQuote(sourceText, m[0])
      if (!match || seenQuotes.has(match.text.toLowerCase())) continue
      seenQuotes.add(match.text.toLowerCase())
      unclearTopics.add(v.topic.topic)
      requirements.push({ id: id(), status: 'unclear', topic: v.topic.topic, statement: v.topic.statement(match.text), quote: match.text })
    }
  }

  for (const miss of MISSING) {
    if (miss.relevant && !miss.relevant.test(sourceText)) continue
    if (miss.test.test(sourceText) || (miss.topic === 'Page count' && unclearTopics.has('Quantity'))) continue
    if (miss.topic === 'Budget' && unclearTopics.has('Budget')) continue
    requirements.push({ id: id(), status: 'missing', topic: miss.topic, statement: miss.statement, quote: '' })
    if (!(miss.topic === 'Deadline' && unclearTopics.has('Timeline'))) questions.push({ id: id(), question: miss.question, reason: miss.reason })
  }

  const riskedTopics = new Set<string>()
  for (const r of requirements.filter((r) => r.status === 'unclear')) {
    if (riskedTopics.has(r.topic)) continue
    riskedTopics.add(r.topic)
    const level = r.topic === 'Timeline' || r.topic === 'Scope boundary' ? 'high' : 'medium'
    const label =
      r.topic === 'Timeline' ? 'No deadline' : r.topic === 'Scope boundary' ? 'Open-ended scope' : r.topic === 'Budget' ? 'Undefined budget' : 'Vague deliverable'
    risks.push({ id: id(), level, label, explanation: r.statement, quote: r.quote })
    const q =
      r.topic === 'Visual style'
        ? `When you say "${r.quote}", could you share 2–3 websites or brands whose look you like?`
        : r.topic === 'Timeline'
          ? `You mentioned "${r.quote}" — what date would count as on time?`
          : r.topic === 'Quantity'
            ? `You mentioned "${r.quote}" — can we fix the exact number and list them?`
            : r.topic === 'Budget'
              ? 'Could you share a rough budget range, even a wide one?'
              : `You mentioned "${r.quote}" — what must be in the first version, and what can wait?`
    questions.unshift({ id: id(), question: q, reason: 'Turns a vague phrase into something we can price.' })
  }

  if (requirements.some((r) => r.status === 'missing' && r.topic === 'Sign-off'))
    risks.push({ id: id(), level: 'medium', label: 'Undefined approvals', explanation: 'No one is named to approve the work, so feedback can arrive late from new people.', quote: '' })
  if (requirements.some((r) => r.status === 'missing' && r.topic === 'Revisions'))
    risks.push({ id: id(), level: 'medium', label: 'Unpaid revisions', explanation: 'With no revision limit agreed, extra rounds are easy to expect for free.', quote: '' })
  if (requirements.some((r) => r.status === 'missing' && r.topic === 'Deadline') && !risks.some((r) => r.label === 'No deadline'))
    risks.push({ id: id(), level: 'high', label: 'No deadline', explanation: 'There is no actual date, so readiness can’t be guaranteed.', quote: '' })

  for (const r of requirements.filter((r) => r.status === 'missing' && ['Content ownership', 'Hosting & maintenance'].includes(r.topic))) {
    deliverables.push({ id: id(), item: r.topic, status: 'to_be_confirmed', quote: '', done: false })
  }

  risks.sort((a, b) => ['high', 'medium', 'low'].indexOf(a.level) - ['high', 'medium', 'low'].indexOf(b.level))

  const confirmedList = deliverables.filter((d) => d.status === 'confirmed').map((d) => d.item)
  const overviewList = confirmedList.filter((d) => d.toLowerCase() !== projectType.toLowerCase()).map((d) => (/^(iOS|Android)/.test(d) ? d : d.toLowerCase()))
  const assumptions: Assumption[] = [
    { id: id(), confidence: 'fairly_sure', statement: 'The client will provide all written text and images.' },
    { id: id(), confidence: 'guessing', statement: projectType === 'Branding' ? 'Final print files must match the supplier’s specs.' : 'The current hosting provider will stay the same.' },
    { id: id(), confidence: 'fairly_sure', statement: 'The client can give feedback within 48 hours to keep the timeline moving.' },
    { id: id(), confidence: 'guessing', statement: 'Two rounds of revisions are included in the price.' },
  ]

  const tbcOr = (topic: string, fallback = TBC) => {
    const unclear = requirements.find((r) => r.status === 'unclear' && r.topic === topic)
    return unclear ? `"${unclear.quote}" (to be confirmed)` : fallback
  }

  const sections = [
    { key: 'overview', label: 'Summary', value: `${projectType} project${overviewList.length ? ` covering ${overviewList.join(', ')}` : ''}.` },
    { key: 'goals', label: 'Goals', value: tbcOr('Visual style') },
    { key: 'scope', label: 'Scope & deliverables', value: confirmedList.length ? confirmedList.map((d) => `• ${d}`).join('\n') : TBC },
    { key: 'timeline', label: 'Timeline', value: tbcOr('Timeline') },
    { key: 'budget', label: 'Budget & constraints', value: tbcOr('Budget') },
    { key: 'content', label: 'Content & assets', value: TBC },
    { key: 'approvals', label: 'Approvals & revisions', value: TBC },
    {
      key: 'missing',
      label: 'Missing info',
      value: requirements.filter((r) => r.status !== 'confirmed').map((r) => `• ${r.topic}: ${r.statement}`).join('\n') || 'None identified.',
    },
  ]

  return {
    sourceText,
    projectTitle: `${projectType} request`,
    projectType,
    requirements,
    assumptions,
    risks,
    sections,
    deliverables,
    questions: questions.slice(0, 8),
    elapsedMs: Date.now() - started,
  }
}
