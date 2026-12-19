'use client'

import { useEffect, useRef, useState } from 'react'
import { ClipboardList, FileText, MessageCircleQuestion, RotateCcw, ShieldCheck } from 'lucide-react'
import type { Branding, BriefResult } from '@/lib/brief-types'
import { composeBrief, composeQuestions } from '@/lib/compose'
import { rulesAudit } from '@/lib/rules-audit'
import { cn } from '@/lib/utils'
import { IntakePanel, type Attachment } from './intake-panel'
import { OriginalRequest } from './original-request'
import { UnderstandingTab } from './understanding-tab'
import { DraftBriefTab, ACCENTS } from './draft-brief-tab'
import { QuestionsTab } from './questions-tab'
import { ChangeRequestTab } from './change-request-tab'
import { CopyButton } from './primitives'

const TABS = [
  { id: 'understanding', label: 'Understanding', icon: ClipboardList },
  { id: 'brief', label: 'Draft brief', icon: FileText },
  { id: 'questions', label: 'Questions', icon: MessageCircleQuestion },
  { id: 'changes', label: 'Change requests', icon: ShieldCheck },
] as const

type TabId = (typeof TABS)[number]['id']
const WORK_STORAGE_KEY = 'briefready-work-v1'
const MAX_REQUEST_LENGTH = 12000

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isBriefResult(value: unknown): value is BriefResult {
  if (!isRecord(value)) return false
  return (
    typeof value.sourceText === 'string' &&
    typeof value.projectTitle === 'string' &&
    typeof value.projectType === 'string' &&
    typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs) &&
    Array.isArray(value.requirements) && value.requirements.every((item) => isRecord(item) && typeof item.id === 'string' && ['confirmed', 'unclear', 'missing'].includes(String(item.status)) && typeof item.topic === 'string' && typeof item.statement === 'string' && typeof item.quote === 'string') &&
    Array.isArray(value.assumptions) && value.assumptions.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.statement === 'string' && ['fairly_sure', 'guessing'].includes(String(item.confidence))) &&
    Array.isArray(value.risks) && value.risks.every((item) => isRecord(item) && typeof item.id === 'string' && ['high', 'medium', 'low'].includes(String(item.level)) && typeof item.label === 'string' && typeof item.explanation === 'string' && typeof item.quote === 'string') &&
    Array.isArray(value.sections) && value.sections.length > 0 && value.sections.every((item) => isRecord(item) && typeof item.key === 'string' && typeof item.label === 'string' && typeof item.value === 'string') &&
    Array.isArray(value.deliverables) && value.deliverables.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.item === 'string' && ['confirmed', 'to_be_confirmed'].includes(String(item.status)) && typeof item.quote === 'string' && typeof item.done === 'boolean') &&
    Array.isArray(value.questions) && value.questions.every((item) => isRecord(item) && typeof item.id === 'string' && typeof item.question === 'string' && typeof item.reason === 'string') &&
    (value.engine === undefined || value.engine === 'ai' || value.engine === 'rules')
  )
}

export function BriefApp() {
  const [text, setText] = useState('')
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BriefResult | null>(null)
  const [tab, setTab] = useState<TabId>('understanding')
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(null)
  const [loadingStage, setLoadingStage] = useState(0)
  const [persistenceReady, setPersistenceReady] = useState(false)
  const [branding, setBranding] = useState<Branding>({
    studio: '',
    email: '',
    accent: ACCENTS[0].value,
    terms: 'Two rounds of revisions are included. Further changes are quoted separately.',
  })
  const resultsRef = useRef<HTMLElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const submitLockRef = useRef(false)
  const activeRequestRef = useRef<AbortController | null>(null)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(WORK_STORAGE_KEY)
      if (saved) {
        const parsed: unknown = JSON.parse(saved)
        if (isRecord(parsed)) {
          if (typeof parsed.text === 'string') setText(parsed.text.slice(0, MAX_REQUEST_LENGTH))
          if (isBriefResult(parsed.result)) setResult(parsed.result)
          if (isRecord(parsed.branding) && typeof parsed.branding.studio === 'string' && typeof parsed.branding.email === 'string' && typeof parsed.branding.terms === 'string' && typeof parsed.branding.accent === 'string') {
            setBranding({ studio: parsed.branding.studio, email: parsed.branding.email, terms: parsed.branding.terms, accent: parsed.branding.accent })
          }
        }
      }
    } catch {
      // Private browsing or disabled storage should not prevent BriefReady from opening.
    }
    setPersistenceReady(true)
  }, [])

  useEffect(() => {
    if (!persistenceReady) return
    try {
      localStorage.setItem(WORK_STORAGE_KEY, JSON.stringify({ text, result, branding }))
    } catch {
      // The app remains usable if the browser storage quota is full or unavailable.
    }
  }, [text, result, branding, persistenceReady])

  useEffect(() => {
    if (!loading) {
      setLoadingStage(0)
      return
    }
    const first = window.setTimeout(() => setLoadingStage(1), 5000)
    const second = window.setTimeout(() => setLoadingStage(2), 11000)
    return () => {
      window.clearTimeout(first)
      window.clearTimeout(second)
    }
  }, [loading])

  function startFresh() {
    activeRequestRef.current?.abort()
    activeRequestRef.current = null
    submitLockRef.current = false
    setLoading(false)
    setText('')
    setAttachment(null)
    setResult(null)
    setError(null)
    setTab('understanding')
    setActiveRequirementId(null)
    try {
      localStorage.removeItem(WORK_STORAGE_KEY)
    } catch {
      // Clearing the in-memory work still succeeds when storage is unavailable.
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function build() {
    if (submitLockRef.current) return
    if (!attachment && text.trim().length < 15) {
      setError('Add a little more detail (at least 15 characters), or choose a sample inquiry.')
      return
    }
    submitLockRef.current = true
    setLoading(true)
    setError(null)
    const started = Date.now()
    const controller = new AbortController()
    activeRequestRef.current = controller
    const timeout = window.setTimeout(() => controller.abort(), 25000)
    try {
      const res = await fetch('/api/brief', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          text,
          file: attachment ? { mediaType: attachment.mediaType, data: attachment.data, name: attachment.name } : null,
        }),
      })
      let data: unknown
      try {
        data = await res.json()
      } catch {
        if (!res.ok) throw new Error(`The brief service returned an unreadable error (HTTP ${res.status}). Please retry.`)
        const fallback = rulesAudit(text.trim() || 'The attachment could not be transcribed.', started)
        setResult({ ...fallback, engine: 'rules' })
        setError('The brief service returned incomplete data. A safe local draft was created; review it before sharing.')
        setTab('understanding')
        return
      }
      if (!res.ok) throw new Error(isRecord(data) && typeof data.error === 'string' ? data.error : `The brief service returned HTTP ${res.status}. Please retry.`)
      if (!isBriefResult(data)) {
        const attachmentText = isRecord(data) && typeof data.sourceText === 'string' ? data.sourceText : ''
        const fallbackText = text.trim() || attachmentText || 'The attachment could not be transcribed.'
        const fallback = rulesAudit(fallbackText, started)
        setResult({ ...fallback, engine: 'rules' })
        setError('The AI response was incomplete. A safe local draft was created; review it before sharing.')
      } else {
        setResult(data)
        if (isRecord(data) && typeof data.warning === 'string') setError(data.warning)
      }
      setTab('understanding')
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (e) {
      if (activeRequestRef.current !== controller) return
      setError(e instanceof DOMException && e.name === 'AbortError' ? 'This is taking longer than 25 seconds. Your request is saved—retry when you’re ready.' : e instanceof Error ? e.message : 'Something went wrong. Please retry.')
    } finally {
      window.clearTimeout(timeout)
      if (activeRequestRef.current === controller) {
        activeRequestRef.current = null
        submitLockRef.current = false
        setLoading(false)
      }
    }
  }

  const update = (fn: (r: BriefResult) => BriefResult) => setResult((r) => (r ? fn(r) : r))

  function onTabKey(e: React.KeyboardEvent, index: number) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    const next = (index + (e.key === 'ArrowRight' ? 1 : -1) + TABS.length) % TABS.length
    setTab(TABS[next].id)
    tabRefs.current[next]?.focus()
  }

  const counts = result
    ? {
        understanding: result.requirements.filter((r) => r.status !== 'confirmed').length,
        brief: result.deliverables.length,
        questions: result.questions.length,
        changes: undefined,
      }
    : null
  const confirmedCount = result?.requirements.filter((r) => r.status === 'confirmed').length ?? 0
  const clarityScore = result?.requirements.length ? Math.round((confirmedCount / result.requirements.length) * 100) : 0

  return (
    <>
      <section className="page-enter mx-auto grid max-w-7xl gap-8 px-4 pt-10 md:px-8 md:pt-16 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
        <div className="flex flex-col gap-5 lg:pt-6">
          <nav aria-label="BriefReady steps" className="flex w-fit flex-wrap gap-1 rounded-full border border-border/80 bg-card/70 p-1 shadow-sm backdrop-blur">
            {[{ label: 'Intake', step: 0 }, { label: 'Clarify', step: 1 }, { label: 'Brief', step: 2 }].map(({ label, step }) => {
              const current = !result ? 0 : tab === 'brief' ? 2 : 1
              const disabled = step > current && !result
              return <button key={label} type="button" disabled={disabled} aria-current={current === step ? 'step' : undefined} onClick={() => {
                if (step === 0) window.scrollTo({ top: 0, behavior: 'smooth' })
                if (step === 1 && result) { setTab('understanding'); resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
                if (step === 2 && result) { setTab('brief'); resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
              }} className={cn('rounded-full px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] transition-colors', current === step ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary disabled:opacity-45')}>{String(step + 1).padStart(2, '0')} · {label}</button>
            })}
          </nav>
          <h1 className="font-serif text-5xl leading-[1.02] tracking-tight text-balance md:text-6xl">
            Paste the request, <em className="hero-gradient">exactly as it arrived.</em>
          </h1>
          <p className="max-w-md text-pretty leading-relaxed text-muted-foreground">
            Email, WhatsApp, a screenshot or a voice note — messy is fine. BriefReady only reports what the client actually wrote, and
            tells you what they didn&apos;t.
          </p>
          <ul className="mt-2 flex flex-col gap-2.5 text-sm">
            <li className="preview-pill group flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl px-2.5 py-2">
              <span className="status-dot status-dot--confirmed size-2 rounded-full bg-confirmed" aria-hidden /> <span>Confirmed points</span><code className="preview-example preview-example--confirmed">✓ “Launch in 3 weeks”</code>
            </li>
            <li className="preview-pill group flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl px-2.5 py-2">
              <span className="status-dot status-dot--unclear size-2 rounded-full bg-unclear" aria-hidden /> <span>Unclear wording</span><code className="preview-example preview-example--unclear">⚠ “Make it modern”</code>
            </li>
            <li className="preview-pill group flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-xl px-2.5 py-2">
              <span className="status-dot status-dot--missing size-2 rounded-full bg-muted-foreground" aria-hidden /> <span>Missing decisions</span><code className="preview-example preview-example--missing">? Budget &amp; domain</code>
            </li>
          </ul>
        </div>
        <IntakePanel
          text={text}
          onTextChange={(value) => { setText(value); if (error) setError(null) }}
          attachment={attachment}
          onAttachmentChange={(value) => { setAttachment(value); if (error) setError(null) }}
          onSubmit={build}
          onRetry={build}
          onStartFresh={startFresh}
          loading={loading}
          loadingStage={loadingStage}
          error={error}
        />
      </section>

      {result && counts && (
        <section ref={resultsRef} aria-labelledby="audit-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-16 md:px-8">
          <div className="mb-6 rounded-3xl border border-accent/25 bg-accent/5 p-5 md:p-6">
            <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-4">
                <div className="relative flex size-16 shrink-0 items-center justify-center">
                  <svg viewBox="0 0 60 60" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
                    <circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" strokeWidth="4" className="text-secondary" />
                    <circle cx="30" cy="30" r="26" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeDasharray="163.36" strokeDashoffset={`${163.36 * (1 - clarityScore / 100)}`} className="text-accent transition-all duration-500" />
                  </svg>
                  <span className="font-serif text-xl font-semibold">{clarityScore}%</span>
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-accent">Scope clarity audit</p>
                  <h2 className="mt-1 font-serif text-2xl tracking-tight">How clear is the scope?</h2>
                  <div className="mt-2 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${clarityScore}%` }} />
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                {(['confirmed', 'unclear', 'missing'] as const).map((status) => {
                  const count = result.requirements.filter((r) => r.status === status).length
                  const tone = status === 'confirmed' ? 'text-confirmed border-confirmed/30 bg-confirmed/10' : status === 'unclear' ? 'text-unclear border-unclear/30 bg-unclear/10' : 'text-muted-foreground border-border bg-secondary/60'
                  const label = status.charAt(0).toUpperCase() + status.slice(1)
                  return <span key={status} className={cn('rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-200', tone)}>{count} {label}</span>
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 border-b border-border pb-6 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">02 · Audit</p>
              <h2 id="audit-title" className="mt-2 font-serif text-4xl tracking-tight text-balance md:text-5xl">
                The brief behind the message.
              </h2>
              <p className="mt-2 text-sm text-muted-foreground">
                Built in {result.elapsedMs < 100 ? 'under 0.1' : (result.elapsedMs / 1000).toFixed(1)}s ·{' '}
                {result.engine === 'rules' ? 'Rule-based audit (AI model unavailable)' : 'AI audit, quotes verified against your text'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <CopyButton label="Copy Full Brief" copiedLabel="Copied!" getText={() => composeBrief(result, branding)} />
              <CopyButton label="Copy Client Follow-Up Questions" copiedLabel="Copied!" variant="outline" disabled={result.questions.length === 0} getText={() => composeQuestions(result, branding)} />
              <button type="button" onClick={() => {
                const blob = new Blob([composeBrief(result, branding)], { type: 'text/markdown;charset=utf-8' })
                const url = URL.createObjectURL(blob)
                const link = document.createElement('a')
                const filename = result.projectTitle.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'briefready-brief'
                link.href = url
                link.download = `${filename}.md`
                link.click()
                window.setTimeout(() => URL.revokeObjectURL(url), 1000)
              }} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary">Download .md</button>
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary">Print / Save as PDF</button>
              <button
                type="button"
                onClick={startFresh}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary"
              >
                <RotateCcw className="size-4" aria-hidden /> Start fresh
              </button>
            </div>
          </div>

          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <aside className="lg:sticky lg:top-24 lg:self-start">
              <OriginalRequest result={result} activeRequirementId={activeRequirementId} onActivate={setActiveRequirementId} />
            </aside>

            <div className="flex min-w-0 flex-col gap-6">
              <div role="tablist" aria-label="Brief views" className="flex gap-1 overflow-x-auto rounded-full border border-border bg-card p-1">
                {TABS.map((t, i) => {
                  const count = counts[t.id]
                  return (
                    <button
                      key={t.id}
                      ref={(el) => {
                        tabRefs.current[i] = el
                      }}
                      role="tab"
                      id={`tab-${t.id}`}
                      aria-selected={tab === t.id}
                      aria-controls={`panel-${t.id}`}
                      tabIndex={tab === t.id ? 0 : -1}
                      onClick={() => setTab(t.id)}
                      onKeyDown={(e) => onTabKey(e, i)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all duration-200',
                        tab === t.id ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <t.icon className="size-4" aria-hidden />
                      {t.label}
                      {count !== undefined && (
                        <span className={cn('rounded-full px-1.5 text-xs', tab === t.id ? 'bg-primary-foreground/15' : 'bg-secondary')}>{count}</span>
                      )}
                    </button>
                  )
                })}
              </div>

              <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="pb-8">
                {tab === 'understanding' && <UnderstandingTab result={result} update={update} activeRequirementId={activeRequirementId} onActivate={setActiveRequirementId} />}
                {tab === 'brief' && <DraftBriefTab result={result} update={update} branding={branding} setBranding={setBranding} />}
                {tab === 'questions' && <QuestionsTab result={result} update={update} branding={branding} />}
                {tab === 'changes' && <ChangeRequestTab result={result} branding={branding} />}
              </div>
              {tab !== 'changes' && (
                <button
                  type="button"
                  onClick={() => {
                    const i = TABS.findIndex((t) => t.id === tab)
                    setTab(TABS[i + 1].id)
                    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                  className="flex items-center justify-between rounded-2xl border border-border bg-card px-5 py-4 text-left font-medium hover:bg-secondary"
                >
                  Next: {TABS[TABS.findIndex((t) => t.id === tab) + 1].label.toLowerCase()}
                  <span aria-hidden className="text-accent">
                    {'→'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </section>
      )}
    </>
  )
}
