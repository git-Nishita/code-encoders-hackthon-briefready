'use client'

import { useEffect, useRef, useState } from 'react'
import { ClipboardList, FileText, MessageCircleQuestion, RotateCcw, ShieldCheck } from 'lucide-react'
import type { Branding, BriefResult } from '@/lib/brief-types'
import { extractTextFromImageClient } from '@/lib/client-ocr'
import { composeAll } from '@/lib/compose'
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

export function BriefApp() {
  const [text, setText] = useState('')
  const [attachment, setAttachment] = useState<Attachment | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<BriefResult | null>(null)
  const [tab, setTab] = useState<TabId>('understanding')
  const [activeRequirementId, setActiveRequirementId] = useState<string | null>(null)
  const [loadingStage, setLoadingStage] = useState(0)
  const [branding, setBranding] = useState<Branding>({
    studio: '',
    email: '',
    accent: ACCENTS[0].value,
    terms: 'Two rounds of revisions are included. Further changes are quoted separately.',
  })
  const resultsRef = useRef<HTMLElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  useEffect(() => {
    if (!loading) {
      setLoadingStage(0)
      return
    }
    const timer = window.setInterval(() => setLoadingStage((stage) => Math.min(stage + 1, 2)), 1800)
    return () => window.clearInterval(timer)
  }, [loading])

  async function postBrief(payload: { text: string; file: { mediaType: string; data: string; name: string } | null }) {
    const res = await fetch('/api/brief', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    })
    const raw = await res.text()
    let data: (BriefResult & { error?: string; code?: string }) | null = null
    try {
      data = raw ? JSON.parse(raw) : null
    } catch {
      data = null
    }
    return { res, data }
  }

  async function build() {
    setLoading(true)
    setError(null)
    try {
      const filePayload = attachment ? { mediaType: attachment.mediaType, data: attachment.data, name: attachment.name } : null
      let { res, data } = await postBrief({ text, file: filePayload })

      // If server AI is unavailable for a screenshot, fall back to browser OCR and re-run with extracted text
      if (!res.ok && data?.code === 'AI_UNAVAILABLE_FOR_IMAGE' && attachment?.mediaType.startsWith('image/')) {
        try {
          const ocrText = await extractTextFromImageClient(attachment.mediaType, attachment.data)
          if (ocrText) {
            const combinedText = [text.trim(), ocrText].filter(Boolean).join('\n\n')
            setText(combinedText)
            ;({ res, data } = await postBrief({ text: combinedText, file: null }))
            if (res.ok && data) {
              data = { ...data, hasTranscript: true }
            }
          } else {
            throw new Error('No readable text could be found in that screenshot. Try pasting the message text directly.')
          }
        } catch (ocrErr) {
          throw new Error(
            ocrErr instanceof Error
              ? ocrErr.message
              : 'Could not read text from the screenshot while the AI model is unavailable. Paste the message as text instead.',
          )
        }
      }

      if (!res.ok || !data) {
        if (res.status === 413) {
          throw new Error('That attachment is too large for the server. Try a smaller PDF or screenshot.')
        }
        throw new Error(data?.error ?? `Request failed (${res.status}). Please try again.`)
      }

      setResult(data)
      setTab('understanding')
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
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
          <p className="section-eyebrow inline-flex w-fit items-center gap-2 rounded-full border border-border/80 bg-card/70 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.19em] text-muted-foreground shadow-sm backdrop-blur">
            <span className="status-live-dot" aria-hidden /> 01 · Intake
          </p>
          <h1 className="font-serif text-5xl leading-[1.02] tracking-tight text-balance md:text-6xl">
            Paste the request, <em className="hero-gradient">exactly as it arrived.</em>
          </h1>
          <p className="max-w-md text-pretty leading-relaxed text-muted-foreground">
            Email, WhatsApp, a screenshot or a voice note — messy is fine. BriefReady only reports what the client actually wrote, and
            tells you what they didn&apos;t.
          </p>
          <ul className="mt-2 flex flex-col gap-2.5 text-sm">
            <li className="flex items-center gap-2.5">
              <span className="status-dot status-dot--confirmed size-2 rounded-full bg-confirmed" aria-hidden /> Confirmed points, each tied to a quote
            </li>
            <li className="flex items-center gap-2.5">
              <span className="status-dot status-dot--unclear size-2 rounded-full bg-unclear" aria-hidden /> Unclear wording like “modern” or “quickly”
            </li>
            <li className="flex items-center gap-2.5">
              <span className="status-dot status-dot--missing size-2 rounded-full bg-muted-foreground" aria-hidden /> Missing decisions marked “To be confirmed”
            </li>
          </ul>
        </div>
        <IntakePanel
          text={text}
          onTextChange={setText}
          attachment={attachment}
          onAttachmentChange={setAttachment}
          onSubmit={build}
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
              <CopyButton label="Copy brief + questions" getText={() => composeAll(result, branding)} />
              <button
                type="button"
                onClick={() => {
                  setResult(null)
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary"
              >
                <RotateCcw className="size-4" aria-hidden /> New request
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
