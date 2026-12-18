'use client'

import { useEffect, useState } from 'react'
import { AlertTriangle, BadgeCheck, Check, Download, ExternalLink, Link2, Loader2, Palette, Plus, Search, Trash2 } from 'lucide-react'
import { TBC, type ApprovalRecord, type Branding, type BriefResult } from '@/lib/brief-types'
import { generateApprovalId, lookupApprovals } from '@/lib/approvals-store'
import { composeAll, composeBrief, encodeShare, toSharePayload } from '@/lib/compose'
import { downloadBriefPdf, fromBriefResultToPdfInput } from '@/lib/pdf-export'
import { verifyBriefSections } from '@/lib/verify-brief'
import { cn } from '@/lib/utils'
import { Badge, Card, CopyButton, EditableText, Quote } from './primitives'

type Update = (fn: (r: BriefResult) => BriefResult) => void

export const ACCENTS = [
  { name: 'Rust', value: '#9a4a2c' },
  { name: 'Forest', value: '#2f6b4f' },
  { name: 'Ink', value: '#2b3a67' },
  { name: 'Charcoal', value: '#2a241f' },
]

export function DraftBriefTab({
  result,
  update,
  branding,
  setBranding,
}: {
  result: BriefResult
  update: Update
  branding: Branding
  setBranding: (b: Branding) => void
}) {
  const [shareUrl, setShareUrl] = useState<string | null>(null)
  const [shareId, setShareId] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  const [linkCopied, setLinkCopied] = useState(false)
  const [lookupQuery, setLookupQuery] = useState('')
  const [approvals, setApprovals] = useState<ApprovalRecord[]>([])
  const [lookingUp, setLookingUp] = useState(false)
  const done = result.deliverables.filter((d) => d.done).length
  const unsupportedCount = result.sections.reduce((acc, s) => acc + (s.unsupportedLines?.length ?? 0), 0)

  useEffect(() => {
    let active = true
    void lookupApprovals('').then((records) => {
      if (active) setApprovals(records)
    })
    return () => {
      active = false
    }
  }, [shareId])

  async function runLookup(query: string) {
    setLookingUp(true)
    try {
      const records = await lookupApprovals(query)
      setApprovals(records)
    } finally {
      setLookingUp(false)
    }
  }

  async function createShare() {
    setSharing(true)
    try {
      const id = shareId ?? generateApprovalId()
      const hash = await encodeShare(toSharePayload(result, branding, id))
      const url = `${window.location.origin}/review#${hash}`
      setShareId(id)
      setShareUrl(url)
      await navigator.clipboard.writeText(url).then(
        () => setLinkCopied(true),
        () => setLinkCopied(false),
      )
    } finally {
      setSharing(false)
    }
  }

  const currentApproval = shareId ? approvals.find((a) => a.id === shareId) ?? null : null

  return (
    <div className="flex flex-col gap-6">
      <Card className="overflow-hidden">
        <div className="flex flex-col gap-1 border-b border-border p-5" style={{ borderTop: `4px solid ${branding.accent}` }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Draft brief{branding.studio.trim() ? ` · ${branding.studio.trim()}` : ''}
            </p>
            {unsupportedCount > 0 ? (
              <Badge tone="unclear">{unsupportedCount} unsupported line{unsupportedCount > 1 ? 's' : ''}</Badge>
            ) : (
              <Badge tone="confirmed">Brief lines verified</Badge>
            )}
          </div>
          <EditableText
            label="Project title"
            multiline={false}
            value={result.projectTitle}
            onChange={(v) => update((r) => ({ ...r, projectTitle: v }))}
            className="font-serif text-3xl tracking-tight"
          />
          <p className="text-sm text-muted-foreground">Click any line to edit it. Unknowns stay as “{TBC}”.</p>
        </div>
        <dl className="divide-y divide-border">
          {result.sections.map((s) => {
            const isTbc = s.value.trim() === TBC
            const unsupported = s.unsupportedLines ?? []
            return (
              <div key={s.key} className="grid gap-1 px-5 py-4 md:grid-cols-[11rem_1fr] md:gap-4">
                <dt className="flex flex-col gap-1 pt-1">
                  <span className="text-sm font-medium text-muted-foreground">{s.label}</span>
                  {s.edited && <span className="text-[11px] font-medium text-accent">Edited by you</span>}
                </dt>
                <dd className="flex flex-col gap-2">
                  <EditableText
                    label={s.label}
                    value={s.value}
                    onChange={(v) =>
                      update((r) => {
                        const updated = r.sections.map((x) =>
                          x.key === s.key ? { ...x, value: v, edited: true, unsupportedLines: [] } : x,
                        )
                        return { ...r, sections: verifyBriefSections(updated, r.sourceText) }
                      })
                    }
                    className={cn(isTbc && 'italic text-unclear')}
                  />
                  {unsupported.length > 0 && (
                    <div role="note" className="flex flex-col gap-1.5 rounded-xl border border-unclear/35 bg-unclear/10 px-3 py-2 text-xs">
                      <p className="flex items-center gap-1.5 font-medium text-foreground">
                        <AlertTriangle className="size-3.5 shrink-0 text-unclear" aria-hidden />
                        Not backed by the client&apos;s message:
                      </p>
                      <ul className="list-disc space-y-0.5 pl-4 text-muted-foreground">
                        {unsupported.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                      <div className="flex flex-wrap gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            update((r) => ({
                              ...r,
                              sections: r.sections.map((x) =>
                                x.key === s.key ? { ...x, value: TBC, unsupportedLines: [] } : x,
                              ),
                            }))
                          }
                          className="rounded-full border border-border bg-card px-2.5 py-0.5 font-medium text-foreground hover:bg-secondary"
                        >
                          Replace with “{TBC}”
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            update((r) => ({
                              ...r,
                              sections: r.sections.map((x) =>
                                x.key === s.key ? { ...x, edited: true, unsupportedLines: [] } : x,
                              ),
                            }))
                          }
                          className="rounded-full border border-border bg-card px-2.5 py-0.5 font-medium text-muted-foreground hover:text-foreground"
                        >
                          Keep anyway
                        </button>
                      </div>
                    </div>
                  )}
                </dd>
              </div>
            )
          })}
        </dl>
      </Card>

      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em]">Deliverables checklist</h3>
          <span className="text-sm text-muted-foreground">
            {done}/{result.deliverables.length} done
          </span>
        </div>
        <ul className="divide-y divide-border">
          {result.deliverables.map((d) => (
            <li key={d.id} className="group flex items-start gap-3 px-5 py-3">
              <input
                type="checkbox"
                checked={d.done}
                aria-label={`Mark ${d.item} done`}
                onChange={(e) =>
                  update((r) => ({ ...r, deliverables: r.deliverables.map((x) => (x.id === d.id ? { ...x, done: e.target.checked } : x)) }))
                }
                className="mt-2 size-4 accent-[var(--primary)]"
              />
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <EditableText
                  label="Deliverable"
                  multiline={false}
                  value={d.item}
                  onChange={(v) => update((r) => ({ ...r, deliverables: r.deliverables.map((x) => (x.id === d.id ? { ...x, item: v } : x)) }))}
                  className={cn(d.done && 'text-muted-foreground line-through')}
                />
                {d.quote && <Quote tone="confirmed">{d.quote}</Quote>}
              </div>
              <button
                type="button"
                onClick={() =>
                  update((r) => ({
                    ...r,
                    deliverables: r.deliverables.map((x) =>
                      x.id === d.id ? { ...x, status: x.status === 'confirmed' ? 'to_be_confirmed' : 'confirmed' } : x,
                    ),
                  }))
                }
                className="mt-1 shrink-0"
                aria-label={`Status: ${d.status === 'confirmed' ? 'confirmed' : 'to be confirmed'}. Click to toggle`}
              >
                <Badge tone={d.status === 'confirmed' ? 'confirmed' : 'unclear'}>{d.status === 'confirmed' ? 'Confirmed' : 'TBC'}</Badge>
              </button>
              <button
                type="button"
                onClick={() => update((r) => ({ ...r, deliverables: r.deliverables.filter((x) => x.id !== d.id) }))}
                className="mt-1 rounded-md p-1 text-muted-foreground opacity-60 hover:bg-secondary hover:text-risk group-hover:opacity-100"
                aria-label={`Remove ${d.item}`}
              >
                <Trash2 className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <div className="border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={() =>
              update((r) => ({
                ...r,
                deliverables: [...r.deliverables, { id: crypto.randomUUID(), item: 'New deliverable', status: 'to_be_confirmed', quote: '', done: false }],
              }))
            }
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          >
            <Plus className="size-4" aria-hidden /> Add deliverable
          </button>
        </div>
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-center gap-2">
          <Palette className="size-4 text-muted-foreground" aria-hidden />
          <h3 className="text-xs font-semibold uppercase tracking-[0.16em]">Your branding on the export</h3>
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Studio or your name</span>
            <input
              value={branding.studio}
              onChange={(e) => setBranding({ ...branding, studio: e.target.value })}
              placeholder="e.g. Pixel & Pine Studio"
              className="rounded-lg border border-input bg-background/60 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-muted-foreground">Your email (for client approvals)</span>
            <input
              type="email"
              value={branding.email}
              onChange={(e) => setBranding({ ...branding, email: e.target.value })}
              placeholder="you@studio.com"
              className="rounded-lg border border-input bg-background/60 px-3 py-2 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
            />
          </label>
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm text-muted-foreground">Accent colour</legend>
          <div className="flex gap-2">
            {ACCENTS.map((a) => (
              <button
                key={a.value}
                type="button"
                onClick={() => setBranding({ ...branding, accent: a.value })}
                aria-pressed={branding.accent === a.value}
                aria-label={a.name}
                className="flex size-8 items-center justify-center rounded-full ring-offset-2 ring-offset-card aria-pressed:ring-2 aria-pressed:ring-foreground"
                style={{ backgroundColor: a.value }}
              >
                {branding.accent === a.value && <Check className="size-4 text-primary-foreground" aria-hidden />}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-muted-foreground">Your terms (added to the brief)</span>
          <textarea
            value={branding.terms}
            onChange={(e) => setBranding({ ...branding, terms: e.target.value })}
            rows={2}
            className="resize-y rounded-lg border border-input bg-background/60 px-3 py-2 leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          />
        </label>
      </Card>

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-secondary/50 p-5">
        <div className="flex flex-wrap gap-2">
          <CopyButton label="Copy brief" getText={() => composeBrief(result, branding)} />
          <CopyButton label="Copy brief + questions" variant="outline" getText={() => composeAll(result, branding)} />
          <button
            type="button"
            onClick={() => downloadBriefPdf(fromBriefResultToPdfInput(result, branding, currentApproval))}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary"
          >
            <Download className="size-4" aria-hidden />
            Download PDF
          </button>
          <button
            type="button"
            onClick={() => void createShare()}
            disabled={sharing}
            className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-60"
          >
            {sharing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Link2 className="size-4" aria-hidden />}
            Create approval link
          </button>
        </div>
        {shareUrl && (
          <div className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-muted-foreground">
                {linkCopied ? 'Link copied. ' : ''}The client sees a read-only brief and can approve it.
              </p>
              {shareId && <Badge tone="neutral">Ref: {shareId}</Badge>}
            </div>
            <div className="flex items-center gap-2">
              <input readOnly value={shareUrl} aria-label="Approval link" className="min-w-0 flex-1 truncate rounded-lg border border-input bg-background/60 px-3 py-1.5 text-xs" onFocus={(e) => e.target.select()} />
              <a href={shareUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground">
                Open <ExternalLink className="size-3" aria-hidden />
              </a>
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">Review the brief before sharing it with a client.</p>
      </div>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BadgeCheck className="size-4 text-confirmed" aria-hidden />
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em]">Saved approvals lookup</h3>
          </div>
          <span className="text-xs text-muted-foreground">{approvals.length} saved</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            value={lookupQuery}
            onChange={(e) => {
              setLookupQuery(e.target.value)
              void runLookup(e.target.value)
            }}
            placeholder="Search by ref code (BR-...), client name, or brief title"
            aria-label="Search saved approvals"
            className="min-w-0 flex-1 rounded-full border border-input bg-background/60 px-4 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
          />
          <button
            type="button"
            onClick={() => void runLookup(lookupQuery)}
            disabled={lookingUp}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-secondary"
          >
            {lookingUp ? <Loader2 className="size-3.5 animate-spin" aria-hidden /> : <Search className="size-3.5" aria-hidden />}
            Look up
          </button>
        </div>
        {approvals.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No approvals recorded yet. When a client approves a shared brief link, it appears here with a timestamp and reference code.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-xl border border-border bg-background/40">
            {approvals.slice(0, 8).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-accent">{a.id}</span>
                    <span className="font-medium text-foreground">{a.briefTitle}</span>
                    <Badge tone={a.status === 'approved' ? 'confirmed' : 'unclear'}>
                      {a.status === 'approved' ? 'Approved' : 'Changes requested'}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    By {a.clientName} · {new Date(a.approvedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                  </p>
                </div>
                {a.shareUrl && (
                  <a href={a.shareUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium hover:bg-secondary">
                    View <ExternalLink className="size-3" aria-hidden />
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}
