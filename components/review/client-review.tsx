'use client'

import { useEffect, useState } from 'react'
import { BadgeCheck, Download, Loader2, Mail, MessageSquareText } from 'lucide-react'
import { generateApprovalId, persistApproval } from '@/lib/approvals-store'
import { decodeShare, emailLinks, type SharePayload } from '@/lib/compose'
import { downloadBriefPdf, fromSharePayloadToPdfInput } from '@/lib/pdf-export'
import { TBC, type ApprovalRecord } from '@/lib/brief-types'
import { cn } from '@/lib/utils'

export function ClientReview() {
  const [state, setState] = useState<'loading' | 'invalid' | 'ready'>('loading')
  const [brief, setBrief] = useState<SharePayload | null>(null)
  const [name, setName] = useState('')
  const [approvedAt, setApprovedAt] = useState<Date | null>(null)
  const [savedRecord, setSavedRecord] = useState<ApprovalRecord | null>(null)

  useEffect(() => {
    const hash = window.location.hash.slice(1)
    if (!hash) {
      setState('invalid')
      return
    }
    decodeShare(hash).then((data) => {
      setBrief(data)
      setState(data ? 'ready' : 'invalid')
    })
  }, [])

  async function recordApproval(status: 'approved' | 'changes_requested') {
    if (!brief) return
    const now = new Date()
    const record: ApprovalRecord = {
      id: brief.id || generateApprovalId(),
      briefTitle: brief.title,
      studio: brief.studio,
      email: brief.email,
      clientName: name.trim() || 'Client',
      status,
      approvedAt: now.toISOString(),
      deliverablesCount: brief.deliverables.length,
      shareUrl: typeof window !== 'undefined' ? window.location.href : undefined,
    }
    if (status === 'approved') setApprovedAt(now)
    setSavedRecord(record)
    await persistApproval(record)
  }

  if (state === 'loading')
    return (
      <div className="flex justify-center py-24 text-muted-foreground">
        <Loader2 className="size-5 animate-spin" aria-label="Loading brief" />
      </div>
    )

  if (state === 'invalid' || !brief)
    return (
      <div className="mx-auto max-w-lg px-4 py-24 text-center">
        <h1 className="font-serif text-3xl">This brief link is incomplete.</h1>
        <p className="mt-2 text-muted-foreground">Ask the sender to copy the full approval link again.</p>
      </div>
    )

  const accent = brief.accent || '#2a241f'
  const tbcCount = brief.sections.filter((s) => s.value.trim() === TBC).length + brief.deliverables.filter((d) => d.tbc).length
  const stamp = approvedAt?.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
  const refCode = savedRecord?.id ?? brief.id
  const approvalBody = approvedAt
    ? `Hi${brief.studio ? ` ${brief.studio}` : ''},\n\nI've reviewed the brief "${brief.title}" and I approve this scope.\n\nApproved by: ${name.trim()}\nScope agreed: ${stamp} (${approvedAt.toISOString()})${refCode ? `\nReference ID: ${refCode}` : ''}\n\nDeliverables:\n${brief.deliverables.map((d) => `• ${d.item}${d.tbc ? ' (to be confirmed)' : ''}`).join('\n')}\n\nAnswers to your questions:\n${brief.questions.map((q, i) => `${i + 1}. ${q}\n   → `).join('\n')}`
    : ''
  const changesBody = `Hi${brief.studio ? ` ${brief.studio}` : ''},\n\nThanks for the brief "${brief.title}". Before I approve, I'd like to change:\n\n• `
  const approveLinks = emailLinks(brief.email, `Scope approved — ${brief.title}`, approvalBody)
  const changeLinks = emailLinks(brief.email, `Changes to the brief — ${brief.title}`, changesBody)

  return (
    <article className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10 md:py-16">
      <header className="flex flex-col gap-3 border-b-4 pb-6" style={{ borderColor: accent }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
            Project brief{brief.studio ? ` from ${brief.studio}` : ''} · for your review
          </p>
          <button
            type="button"
            onClick={() => downloadBriefPdf(fromSharePayloadToPdfInput(brief, savedRecord))}
            className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-secondary"
          >
            <Download className="size-3.5" aria-hidden /> Download PDF
          </button>
        </div>
        <h1 className="font-serif text-4xl tracking-tight text-balance md:text-5xl">{brief.title}</h1>
        <p className="text-sm text-muted-foreground">
          Prepared {new Date(brief.createdAt).toLocaleDateString(undefined, { dateStyle: 'long' })}
          {tbcCount > 0 && ` · ${tbcCount} item${tbcCount > 1 ? 's' : ''} still to be confirmed`}
          {brief.id && ` · Ref ${brief.id}`}
        </p>
      </header>

      {approvedAt && (
        <div role="status" className="flex items-center gap-3 rounded-2xl border border-confirmed/30 bg-confirmed/10 p-4 text-confirmed">
          <BadgeCheck className="size-6 shrink-0" aria-hidden />
          <p className="text-sm">
            <strong className="font-semibold">Scope agreed</strong> by {name.trim()} on {stamp}
            {refCode ? ` (Saved · Ref ${refCode})` : ''}. Send the confirmation below so it&apos;s on record.
          </p>
        </div>
      )}

      <dl className="divide-y divide-border rounded-2xl border border-border bg-card">
        {brief.sections.map((s) => (
          <div key={s.label} className="grid gap-1 px-5 py-4 md:grid-cols-[11rem_1fr] md:gap-4">
            <dt className="text-sm font-medium text-muted-foreground">{s.label}</dt>
            <dd className={cn('whitespace-pre-wrap leading-relaxed', s.value.trim() === TBC && 'italic text-unclear')}>{s.value}</dd>
          </div>
        ))}
      </dl>

      <section className="flex flex-col gap-3">
        <h2 className="font-serif text-2xl">Deliverables</h2>
        <ul className="flex flex-col gap-2">
          {brief.deliverables.map((d) => (
            <li key={d.item} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
              <span>{d.item}</span>
              {d.tbc && <span className="text-xs font-semibold uppercase tracking-wider text-unclear">To be confirmed</span>}
            </li>
          ))}
        </ul>
      </section>

      {brief.questions.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-serif text-2xl">Questions for you</h2>
          <ol className="flex list-decimal flex-col gap-2 pl-5 leading-relaxed">
            {brief.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </section>
      )}

      {brief.terms && (
        <section className="flex flex-col gap-2">
          <h2 className="font-serif text-2xl">Terms</h2>
          <p className="whitespace-pre-wrap leading-relaxed text-muted-foreground">{brief.terms}</p>
        </section>
      )}

      <details className="rounded-2xl border border-border bg-card p-5">
        <summary className="cursor-pointer text-sm font-medium">Your original message</summary>
        <p className="mt-3 whitespace-pre-wrap font-serif italic leading-relaxed text-muted-foreground">{brief.original}</p>
      </details>

      <section className="flex flex-col gap-4 rounded-2xl border border-border bg-secondary/60 p-5">
        {!approvedAt ? (
          <>
            <h2 className="font-serif text-2xl">Happy with this scope?</h2>
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-muted-foreground">Your full name</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="rounded-full border border-input bg-card px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
              />
            </label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={name.trim().length < 2}
                onClick={() => void recordApproval('approved')}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-full px-5 py-3 font-medium text-primary-foreground disabled:opacity-50"
                style={{ backgroundColor: accent }}
              >
                <BadgeCheck className="size-4" aria-hidden /> Approve this scope
              </button>
              <a
                href={changeLinks.mailto}
                onClick={() => {
                  if (name.trim().length >= 2) void recordApproval('changes_requested')
                }}
                className="inline-flex items-center gap-2 rounded-full border border-border bg-card px-5 py-3 text-sm font-medium hover:bg-secondary"
              >
                <MessageSquareText className="size-4" aria-hidden /> Request changes
              </a>
            </div>
          </>
        ) : (
          <>
            <h2 className="font-serif text-2xl">Send your approval</h2>
            <p className="text-sm text-muted-foreground">
              Opens your email app with a timestamped confirmation{brief.email ? ` addressed to ${brief.email}` : ''}. Add your answers to the questions if you can.
            </p>
            <div className="flex flex-wrap gap-2">
              <a href={approveLinks.mailto} className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 font-medium text-primary-foreground">
                <Mail className="size-4" aria-hidden /> Email my approval
              </a>
              <a href={approveLinks.gmail} target="_blank" rel="noreferrer" className="inline-flex items-center rounded-full border border-border bg-card px-4 py-3 text-sm font-medium">
                Gmail
              </a>
            </div>
          </>
        )}
      </section>

      <p className="text-center text-xs text-muted-foreground">Prepared with BriefReady. Approval status is saved for lookup by reference code.</p>
    </article>
  )
}
