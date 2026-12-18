import { findQuote } from './quotes'
import { verifyBriefSections } from './verify-brief'
import {
  TBC,
  type Assumption,
  type BriefResult,
  type Deliverable,
  type MindChange,
  type Question,
  type Requirement,
  type Risk,
} from './brief-types'

type Topic = { topic: string; statement: (q: string) => string }

const VAGUE: Array<{ re: RegExp; topic: Topic }> = [
  {
    re: /\b(modern|clean|professional|premium|sleek|minimal(?:ist)?|elegant|fresh|bold|earthy|not boring|feels? like us|nice|beautiful|stylish|look(?:s)? good|thoda modern|simple sa|accha dikhna chahiye|sahi lagna chahiye|desi touch)\b(?:[ ,]+(?:and |aur |but )?(?:modern|clean|professional|premium|earthy|not boring|clean look))*/gi,
    topic: { topic: 'Visual style', statement: (q) => `The style is described as "${q}" — taste words, not defined brand guidelines.` },
  },
  {
    re: /\b(quickly|asap|as soon as possible|soon|urgent(?:ly)?|fast turnaround|right away|coming up|jaldi chahiye|thoda jaldi|fatafat|jaldi se|agle hafte|ek mahine mein)\b/gi,
    topic: { topic: 'Timeline', statement: (q) => `Timing is described as "${q}" but no firm calendar date is fixed.` },
  },
  {
    re: /\b(maybe \d+(?: or \d+)? \w+|\d+ or \d+ \w+|a few \w+|some \w+ ideas|several \w+|lagbhag \d+ \w+)\b/gi,
    topic: { topic: 'Quantity', statement: (q) => `The amount is approximate ("${q}") rather than fixed.` },
  },
  {
    re: /\b(flexible(?:-ish)?|reasonable|affordable|not too expensive|cheap|thoda tight|zyada mehenga nahi|kam budget)\b/gi,
    topic: { topic: 'Budget', statement: (q) => `Budget is described as "${q}" with no confirmed figure.` },
  },
  {
    re: /\b(something simple|simple to start|simple rakho|add stuff later|baad mein add|dekh lenge|aap batao|and so on|etc\.?|and more|eventually|probably|if that's something you do)\b/gi,
    topic: { topic: 'Scope boundary', statement: (q) => `"${q}" leaves the edge of the scope open.` },
  },
]

const FEATURES: Array<{ re: RegExp; item: string }> = [
  { re: /\bwebsite redesign(?:ed)?|website redesigned|redesign(?:ed)? (?:our |the )?website/i, item: 'Website redesign' },
  { re: /\b(?:new |a |ek )?website\b/i, item: 'Website' },
  { re: /\b(?:mobile )?app like [\w ]+?(?= but| for|[.,])/i, item: 'App' },
  { re: /\bpricing page\b/i, item: 'Pricing page' },
  { re: /\bmenu(?: page)?\b/i, item: 'Menu page' },
  { re: /\bgallery\b/i, item: 'Gallery' },
  { re: /\b(?:table )?booking form|table booking|reservations?\b/i, item: 'Table booking form' },
  { re: /\bcatering\b/i, item: 'Catering section' },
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

const DATE_RE =
  /\b(\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|by (?:monday|tuesday|wednesday|thursday|friday|end of \w+)|in \d+ (?:days|weeks|months)|deadline (?:is|of) [^.,\n]+|before [A-Z][a-z]+|\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+tak)/i

const BUDGET_RE =
  /((?:\$|₹|£|€)\s?\d[\d,]*(?:\.\d+)?(?:\s?[kKlL])?|\b(?:rs\.?|inr|usd)\s?\d[\d,]*(?:\s?(?:k|hazar|lakh|crore))?|\b\d+(?:\.\d+)?\s?(?:k|hazar|lakh|crore)\b(?:\s?(?:hai|budget|rupees|rs|inr))?|budget\s+(?:is|of|around|about)?\s*(?:\$|₹|£|€)?\d[\d,]*(?:\s?(?:k|hazar|lakh))?)/i

const CONTENT_RE =
  /\b(?:copy|copywriting|content|written text|text|images|photos|photography)\b[^.\n]*\b(?:provide|supply|send|share|write|hamare paas|hum denge|aap likh|we have|we will|you write)\b|\b(?:photos|images|text|content)\s+(?:hamare paas|hum denge|aap likh doge|we'll send|we have)\b/i

const APPROVAL_RE =
  /\b(?:final\s+)?(?:approval|sign[- ]?off)\s+(?:[A-Z][a-z]+(?:\s+(?:sir|ma'am|ji))?|[a-z]+\s+denge|will\s+be\s+given\s+by\s+[A-Z][a-z]+)|\b[A-Z][a-z]+(?:\s+(?:sir|ma'am|ji))?\s+(?:will\s+approve|approval\s+denge|has\s+final\s+say)\b/i

const PAGE_COUNT_RE = /\b(\d+)\s+(pages?|screens?)\b/i

const MISSING: Array<{ test: RegExp; topic: string; statement: string; question: string; reason: string; relevant?: RegExp }> = [
  {
    test: DATE_RE,
    topic: 'Deadline',
    statement: 'A specific completion date is not provided.',
    question: 'What is the exact date this needs to be live, and is that date fixed or flexible?',
    reason: 'Sets the schedule and whether rush pricing applies.',
  },
  {
    test: BUDGET_RE,
    topic: 'Budget',
    statement: 'There is no defined budget range.',
    question: 'Do you have a budget range in mind for this project?',
    reason: 'Determines what scope is realistic.',
  },
  {
    test: CONTENT_RE,
    topic: 'Content ownership',
    statement: 'Who supplies the written content and images is not stated.',
    question: 'Will you provide the final text and images, or should content creation be part of this project?',
    reason: 'Content creation can double the effort.',
  },
  {
    test: APPROVAL_RE,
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
    test: PAGE_COUNT_RE,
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

function splitChatTurns(text: string): string[] {
  return text
    .split(/\n+/)
    .map((line) => line.replace(/^\[[^\]]+\]\s*(?:Client|User|Sender)?:\s*/i, '').trim())
    .filter(Boolean)
}

function detectMindChanges(sourceText: string): { changes: MindChange[]; cancelledItems: Set<string>; latestPageCount: string | null } {
  const changes: MindChange[] = []
  const cancelledItems = new Set<string>()
  let latestPageCount: string | null = null
  const turns = splitChatTurns(sourceText)

  for (const turn of turns) {
    // Pattern 1: removals ("actually blog hata do", "don't need blog", "scratch the blog", "blog nahi chahiye")
    const removeMatch =
      turn.match(/(?:actually\s+)?([a-z][a-z ]{1,25}?)\s+(?:hata do|nahi chahiye|band karo|cancel kar do|skip kar do)/i) ??
      turn.match(/(?:actually\s+|never\s*mind,?\s*)?(?:scratch|remove|drop|skip|we don't need|don't need)\s+(?:the\s+)?([a-z][a-z ]{1,25}?)(?:\s+right now|\s+anymore|[.,]|$)/i)

    if (removeMatch?.[1]) {
      const target = removeMatch[1].trim()
      const matchedFeature = FEATURES.find((f) => f.re.test(target))
      const itemName = matchedFeature ? matchedFeature.item : target
      cancelledItems.add(itemName.toLowerCase())
      const q = findQuote(sourceText, removeMatch[0])?.text ?? turn.slice(0, 90)
      changes.push({
        id: crypto.randomUUID(),
        earlier: itemName,
        updated: `Removed / dropped (${itemName} not needed now)`,
        quote: q,
      })
    }

    // Pattern 2: numeric / count revisions ("pehle bola tha 5 pages, ab 6 pages chahiye" or "instead of 5 pages make it 8 pages")
    const countRevision =
      turn.match(/pehle\s+(?:bola tha|kaha tha)\s+(\d+\s+(?:pages?|screens?))[^.\n]*?\bab\s+(\d+\s+(?:pages?|screens?))/i) ??
      turn.match(/instead of\s+(\d+\s+(?:pages?|screens?))[^.\n]*?(?:make it|need|want)\s+(\d+\s+(?:pages?|screens?))/i)

    if (countRevision) {
      latestPageCount = countRevision[2]
      const q = findQuote(sourceText, countRevision[0])?.text ?? turn.slice(0, 90)
      changes.push({
        id: crypto.randomUUID(),
        earlier: countRevision[1],
        updated: countRevision[2],
        quote: q,
      })
    }

    // Pattern 3: date/deadline reversal ("actually launch 20 March tak", "ignore earlier date")
    const dateRevision = turn.match(/(?:actually|ab|instead|new deadline)[^.\n]*?(\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+tak)?)/i)
    if (dateRevision && /\b(jaldi|soon|earlier|pehle|before)\b/i.test(sourceText)) {
      const q = findQuote(sourceText, dateRevision[0])?.text ?? turn.slice(0, 90)
      changes.push({
        id: crypto.randomUUID(),
        earlier: 'Vague earlier timing',
        updated: dateRevision[1],
        quote: q,
      })
    }
  }

  return { changes, cancelledItems, latestPageCount }
}

function findLastMatch(text: string, re: RegExp): RegExpMatchArray | null {
  const flags = re.flags.includes('g') ? re.flags : `${re.flags}g`
  const globalRe = new RegExp(re.source, flags)
  let last: RegExpMatchArray | null = null
  for (const m of text.matchAll(globalRe)) {
    last = m
  }
  return last
}

export function rulesAudit(sourceText: string, started: number): BriefResult {
  const id = () => crypto.randomUUID()
  const requirements: Requirement[] = []
  const risks: Risk[] = []
  const deliverables: Deliverable[] = []
  const questions: Question[] = []
  const seenQuotes = new Set<string>()
  const projectType = detectType(sourceText)
  const { changes: mindChanges, cancelledItems, latestPageCount } = detectMindChanges(sourceText)

  for (const f of FEATURES) {
    if (cancelledItems.has(f.item.toLowerCase())) continue
    const m = sourceText.match(f.re)
    if (!m) continue
    if (deliverables.some((d) => d.item === f.item || (f.item === 'Website' && d.item === 'Website redesign'))) continue
    const match = findQuote(sourceText, m[0])
    if (!match) continue
    if (!f.item.includes('(reference)')) deliverables.push({ id: id(), item: f.item, status: 'confirmed', quote: match.text, done: false })
    requirements.push({ id: id(), status: 'confirmed', topic: f.item, statement: `The client asks for: ${f.item.toLowerCase()}.`, quote: match.text })
    seenQuotes.add(match.text.toLowerCase())
  }

  const dateMatch = findLastMatch(sourceText, DATE_RE)
  if (dateMatch) {
    const q = findQuote(sourceText, dateMatch[0])
    if (q) {
      seenQuotes.add(q.text.toLowerCase())
      requirements.push({ id: id(), status: 'confirmed', topic: 'Deadline', statement: `Target date stated: ${q.text}.`, quote: q.text })
    }
  }

  const budgetMatch = findLastMatch(sourceText, BUDGET_RE)
  if (budgetMatch) {
    const q = findQuote(sourceText, budgetMatch[0])
    if (q) {
      seenQuotes.add(q.text.toLowerCase())
      requirements.push({ id: id(), status: 'confirmed', topic: 'Budget', statement: `Stated budget: ${q.text}.`, quote: q.text })
    }
  }

  const contentMatch = findLastMatch(sourceText, CONTENT_RE)
  if (contentMatch) {
    const q = findQuote(sourceText, contentMatch[0])
    if (q) {
      seenQuotes.add(q.text.toLowerCase())
      requirements.push({ id: id(), status: 'confirmed', topic: 'Content ownership', statement: `Content split mentioned: ${q.text}.`, quote: q.text })
    }
  }

  const approvalMatch = findLastMatch(sourceText, APPROVAL_RE)
  if (approvalMatch) {
    const q = findQuote(sourceText, approvalMatch[0])
    if (q) {
      seenQuotes.add(q.text.toLowerCase())
      requirements.push({ id: id(), status: 'confirmed', topic: 'Sign-off', statement: `Approval contact named: ${q.text}.`, quote: q.text })
    }
  }

  const lastPageMatch = findLastMatch(sourceText, PAGE_COUNT_RE)
  const pageMatch = latestPageCount ? findQuote(sourceText, latestPageCount) : lastPageMatch ? findQuote(sourceText, lastPageMatch[0]) : null
  if (pageMatch) {
    seenQuotes.add(pageMatch.text.toLowerCase())
    requirements.push({ id: id(), status: 'confirmed', topic: 'Page count', statement: `Latest requested size: ${pageMatch.text}.`, quote: pageMatch.text })
  }

  const unclearTopics = new Set<string>()
  for (const v of VAGUE) {
    for (const m of sourceText.matchAll(v.re)) {
      if (v.topic.topic === 'Timeline' && dateMatch) continue
      if (v.topic.topic === 'Budget' && budgetMatch) continue
      const match = findQuote(sourceText, m[0])
      if (!match || seenQuotes.has(match.text.toLowerCase())) continue
      seenQuotes.add(match.text.toLowerCase())
      unclearTopics.add(v.topic.topic)
      requirements.push({ id: id(), status: 'unclear', topic: v.topic.topic, statement: v.topic.statement(match.text), quote: match.text })
    }
  }

  for (const miss of MISSING) {
    if (miss.relevant && !miss.relevant.test(sourceText)) continue
    if (miss.topic === 'Deadline' && dateMatch) continue
    if (miss.topic === 'Budget' && budgetMatch) continue
    if (miss.topic === 'Content ownership' && contentMatch) continue
    if (miss.topic === 'Sign-off' && approvalMatch) continue
    if (miss.topic === 'Page count' && pageMatch) continue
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

  if (mindChanges.length > 0) {
    risks.push({
      id: id(),
      level: 'medium',
      label: 'Mid-thread changes',
      explanation: `The client changed or cancelled ${mindChanges.length} item(s) later in the thread — confirm the latest list before quoting.`,
      quote: mindChanges[0].quote,
    })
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
    { id: id(), confidence: 'fairly_sure', statement: contentMatch ? 'Copywriting vs supplied photos split needs written sign-off.' : 'The client will provide all written text and images.' },
    { id: id(), confidence: 'guessing', statement: projectType === 'Branding' ? 'Final print files must match the supplier’s specs.' : 'The current hosting provider will stay the same.' },
    { id: id(), confidence: 'fairly_sure', statement: 'The client can give feedback within 48 hours to keep the timeline moving.' },
    { id: id(), confidence: 'guessing', statement: 'Two rounds of revisions are included in the price.' },
  ]

  const confirmedOrTbc = (topic: string, fallback = TBC) => {
    const confirmed = requirements.find((r) => r.status === 'confirmed' && r.topic === topic)
    if (confirmed) return confirmed.quote
    const unclear = requirements.find((r) => r.status === 'unclear' && r.topic === topic)
    return unclear ? `"${unclear.quote}" (to be confirmed)` : fallback
  }

  const rawSections = [
    { key: 'overview', label: 'Project overview', value: `${projectType} project${overviewList.length ? ` covering ${overviewList.join(', ')}` : ''}.` },
    { key: 'goals', label: 'Goals', value: confirmedOrTbc('Visual style') },
    { key: 'scope', label: 'Scope & features', value: confirmedList.length ? confirmedList.map((d) => `• ${d}`).join('\n') : TBC },
    { key: 'timeline', label: 'Timeline', value: confirmedOrTbc('Deadline', confirmedOrTbc('Timeline')) },
    { key: 'budget', label: 'Budget', value: confirmedOrTbc('Budget') },
    { key: 'content', label: 'Content & assets', value: confirmedOrTbc('Content ownership') },
    { key: 'approvals', label: 'Approvals & revisions', value: confirmedOrTbc('Sign-off') },
  ]

  const sections = verifyBriefSections(rawSections, sourceText)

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
    mindChanges,
    elapsedMs: Date.now() - started,
  }
}
