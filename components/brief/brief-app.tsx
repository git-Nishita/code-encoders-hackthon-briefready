'use client'

import { useRef, useState } from 'react'
import { ClipboardList, FileText, MessageCircleQuestion, RotateCcw, ShieldCheck } from 'lucide-react'
import type { Branding, BriefResult } from '@/lib/brief-types'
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
  const [branding, setBranding] = useState<Branding>({
    studio: '',
    email: '',
    accent: ACCENTS[0].value,
    terms: 'Two rounds of revisions are included. Further changes are quoted separately.',
  })
  const resultsRef = useRef<HTMLElement>(null)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])

  async function build() {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/brief', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          text,
          file: attachment ? { mediaType: attachment.mediaType, data: attachment.data, name: attachment.name } : null,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong.')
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

  return (
    <>
      <section className="mx-auto grid max-w-7xl gap-8 px-4 pt-10 md:px-8 md:pt-16 lg:grid-cols-[1fr_1.1fr] lg:gap-14">
        <div className="flex flex-col gap-5 lg:pt-6">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">01 · Intake</p>
          <h1 className="font-serif text-5xl leading-[1.02] tracking-tight text-balance md:text-6xl">
            Paste the request, <em className="text-accent">exactly as it arrived.</em>
          </h1>
          <p className="max-w-md text-pretty leading-relaxed text-muted-foreground">
            Email, WhatsApp, a screenshot or a voice note — messy is fine. BriefReady only reports what the client actually wrote, and
            tells you what they didn&apos;t.
          </p>
          <ul className="mt-2 flex flex-col gap-2.5 text-sm">
            <li className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-confirmed" aria-hidden /> Confirmed points, each tied to a quote
            </li>
            <li className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-unclear" aria-hidden /> Unclear wording like “modern” or “quickly”
            </li>
            <li className="flex items-center gap-2.5">
              <span className="size-2 rounded-full bg-muted-foreground" aria-hidden /> Missing decisions marked “To be confirmed”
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
          error={error}
        />
      </section>

      {result && counts && (
        <section ref={resultsRef} aria-labelledby="audit-title" className="mx-auto max-w-7xl scroll-mt-20 px-4 pt-16 md:px-8">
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
              <OriginalRequest result={result} />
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
                        'inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-colors',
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
                {tab === 'understanding' && <UnderstandingTab result={result} update={update} />}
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
