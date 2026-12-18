'use client'

import { ArrowRight, Plus, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import type { BriefResult, Requirement, RequirementStatus } from '@/lib/brief-types'
import { cn } from '@/lib/utils'
import { Badge, Card, EditableText, Quote, SectionTitle } from './primitives'

type Update = (fn: (r: BriefResult) => BriefResult) => void

const GROUPS: { status: RequirementStatus; title: string; dot: string; empty: string }[] = [
  { status: 'confirmed', title: 'Confirmed', dot: 'bg-confirmed', empty: 'Nothing was stated clearly enough to confirm.' },
  { status: 'unclear', title: 'Unclear wording', dot: 'bg-unclear', empty: 'No vague wording found.' },
  { status: 'missing', title: 'Missing decisions', dot: 'bg-muted-foreground', empty: 'No essential decisions are missing.' },
]

const NEXT: Record<RequirementStatus, RequirementStatus> = { confirmed: 'unclear', unclear: 'missing', missing: 'confirmed' }
const LABEL: Record<RequirementStatus, string> = { confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing' }

export function UnderstandingTab({ result, update, activeRequirementId, onActivate }: { result: BriefResult; update: Update; activeRequirementId: string | null; onActivate: (id: string | null) => void }) {
  const setReq = (id: string, patch: Partial<Requirement>) =>
    update((r) => ({ ...r, requirements: r.requirements.map((q) => (q.id === id ? { ...q, ...patch } : q)) }))

  const counts = GROUPS.map((g) => result.requirements.filter((r) => r.status === g.status).length)

  return (
    <div className="flex flex-col gap-8">
      <div className="grid grid-cols-3 overflow-hidden rounded-2xl border border-border bg-card">
        {GROUPS.map((g, i) => (
          <div key={g.status} className="flex flex-col gap-1 border-r border-border p-4 last:border-r-0">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className={`size-2 rounded-full ${g.dot}`} aria-hidden />
              {g.title}
            </span>
            <span className="font-serif text-3xl">{counts[i]}</span>
          </div>
        ))}
      </div>

      {result.risks.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em]">
              <TriangleAlert className="size-4 text-risk" aria-hidden /> Scope risks
            </span>
            <span className="text-sm text-muted-foreground">{result.risks.length}</span>
          </div>
          <ul className="divide-y divide-border">
            {result.risks.map((risk) => (
              <li key={risk.id} className="flex flex-col gap-2 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={risk.level}>{risk.level} risk</Badge>
                  <span className="text-sm text-muted-foreground">{risk.label}</span>
                </div>
                <p className="leading-relaxed">{risk.explanation}</p>
                {risk.quote && <Quote tone={risk.level === 'high' ? 'risk' : 'unclear'}>{risk.quote}</Quote>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {result.mindChanges && result.mindChanges.length > 0 && (
        <Card className="overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em]">
              <RefreshCw className="size-4 text-accent" aria-hidden /> Client changed their mind
            </span>
            <span className="text-sm text-muted-foreground">{result.mindChanges.length}</span>
          </div>
          <ul className="divide-y divide-border">
            {result.mindChanges.map((mc) => (
              <li key={mc.id} className="flex flex-col gap-2 px-5 py-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="line-through text-muted-foreground">{mc.earlier}</span>
                  <ArrowRight className="size-3.5 text-accent" aria-hidden />
                  <span className="font-medium text-foreground">{mc.updated}</span>
                </div>
                {mc.quote && <Quote tone="unclear">{mc.quote}</Quote>}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {GROUPS.map((g) => {
        const items = result.requirements.filter((r) => r.status === g.status)
        return (
          <section key={g.status} className="flex flex-col gap-3" aria-label={g.title}>
            <div className="flex items-center justify-between">
              <SectionTitle dot={g.dot} count={items.length}>
                {g.title}
              </SectionTitle>
              {g.status === 'missing' && (
                <button
                  type="button"
                  onClick={() =>
                    update((r) => ({
                      ...r,
                      requirements: [
                        ...r.requirements,
                        { id: crypto.randomUUID(), status: 'missing', topic: 'New item', statement: 'Describe the missing decision.', quote: '' },
                      ],
                    }))
                  }
                  className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
                >
                  <Plus className="size-4" aria-hidden /> Add
                </button>
              )}
            </div>
            {items.length === 0 && <p className="text-sm text-muted-foreground">{g.empty}</p>}
            <ul className="flex flex-col gap-3">
              {items.map((req) => (
                <li key={req.id} onMouseEnter={() => req.status !== 'missing' && onActivate(req.id)} onMouseLeave={() => req.status !== 'missing' && onActivate(null)} onFocusCapture={() => req.status !== 'missing' && onActivate(req.id)} onClick={() => req.status !== 'missing' && onActivate(req.id)}>
                  <Card className={cn('group flex flex-col gap-2 p-4 transition-all duration-200', activeRequirementId === req.id && 'border-accent/50 shadow-[0_0_20px_rgba(217,138,108,0.12)] ring-1 ring-accent/25')}>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setReq(req.id, { status: NEXT[req.status] })}
                        title="Click to change status"
                        aria-label={`Status ${LABEL[req.status]}. Change to ${LABEL[NEXT[req.status]]}`}
                      >
                        <Badge tone={req.status}>{LABEL[req.status]}</Badge>
                      </button>
                      <EditableText
                        label="Topic"
                        multiline={false}
                        value={req.topic}
                        onChange={(v) => setReq(req.id, { topic: v })}
                        className="flex-1 text-sm font-medium text-muted-foreground"
                      />
                      <button
                        type="button"
                        onClick={() => update((r) => ({ ...r, requirements: r.requirements.filter((q) => q.id !== req.id) }))}
                        className="rounded-md p-1 text-muted-foreground opacity-60 hover:bg-secondary hover:text-risk group-hover:opacity-100"
                        aria-label={`Remove ${req.topic}`}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                    <EditableText label={`${req.topic} statement`} value={req.statement} onChange={(v) => setReq(req.id, { statement: v })} />
                    {req.quote && <Quote tone={req.status === 'confirmed' ? 'confirmed' : 'unclear'}>{req.quote}</Quote>}
                    {req.unverified && (
                      <p className="text-xs text-muted-foreground">
                        The supporting quote couldn&apos;t be found in the original text, so this was moved to unclear.
                      </p>
                    )}
                  </Card>
                </li>
              ))}
            </ul>
          </section>
        )
      })}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
          <Badge tone="confirmed">Editable</Badge>
          <span className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">What I assumed</span>
          <p className="w-full text-sm text-muted-foreground">None of this is in the client&apos;s words — fix anything wrong before it reaches them.</p>
        </div>
        <ul className="divide-y divide-border">
          {result.assumptions.map((a) => (
            <li key={a.id} className="group flex flex-col gap-2 px-5 py-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    update((r) => ({
                      ...r,
                      assumptions: r.assumptions.map((x) =>
                        x.id === a.id ? { ...x, confidence: x.confidence === 'guessing' ? 'fairly_sure' : 'guessing' } : x,
                      ),
                    }))
                  }
                  aria-label={`Confidence: ${a.confidence === 'guessing' ? 'guessing' : 'fairly sure'}. Click to toggle`}
                >
                  <Badge tone={a.confidence === 'guessing' ? 'neutral' : 'medium'}>{a.confidence === 'guessing' ? 'Guessing' : 'Fairly sure'}</Badge>
                </button>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => update((r) => ({ ...r, assumptions: r.assumptions.filter((x) => x.id !== a.id) }))}
                  className="rounded-md p-1 text-muted-foreground opacity-60 hover:bg-secondary hover:text-risk group-hover:opacity-100"
                  aria-label="Remove assumption"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
              <EditableText
                label="Assumption"
                value={a.statement}
                onChange={(v) => update((r) => ({ ...r, assumptions: r.assumptions.map((x) => (x.id === a.id ? { ...x, statement: v } : x)) }))}
              />
            </li>
          ))}
        </ul>
        <div className="border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() =>
              update((r) => ({
                ...r,
                assumptions: [...r.assumptions, { id: crypto.randomUUID(), confidence: 'guessing', statement: 'New assumption' }],
              }))
            }
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <Plus className="size-4" aria-hidden /> Add assumption
          </button>
        </div>
      </Card>
    </div>
  )
}
