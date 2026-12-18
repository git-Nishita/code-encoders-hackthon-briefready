'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, CheckCircle2, Loader2, Mail, MessageSquareReply, Plus, Send, Sparkles, Trash2 } from 'lucide-react'
import type { ApplyReplyOutput } from '@/lib/apply-reply'
import type { Branding, BriefResult } from '@/lib/brief-types'
import { composeAll, composeQuestions, emailLinks } from '@/lib/compose'
import { Badge, Card, CopyButton, EditableText } from './primitives'

type Update = (fn: (r: BriefResult) => BriefResult) => void

export function QuestionsTab({ result, update, branding }: { result: BriefResult; update: Update; branding: Branding }) {
  const [to, setTo] = useState('')
  const [includeBrief, setIncludeBrief] = useState(true)
  const [clientReply, setClientReply] = useState('')
  const [applyingReply, setApplyingReply] = useState(false)
  const [replyError, setReplyError] = useState<string | null>(null)
  const [replySummary, setReplySummary] = useState<Omit<ApplyReplyOutput, 'updatedResult'> | null>(null)

  const move = (index: number, dir: -1 | 1) =>
    update((r) => {
      const qs = [...r.questions]
      const target = index + dir
      if (target < 0 || target >= qs.length) return r
      ;[qs[index], qs[target]] = [qs[target], qs[index]]
      return { ...r, questions: qs }
    })

  async function applyClientReply() {
    const replyText = clientReply.trim()
    if (replyText.length < 2) return
    setApplyingReply(true)
    setReplyError(null)
    try {
      const editedKeys = result.sections.filter((s) => s.edited).map((s) => s.key)
      const res = await fetch('/api/apply-reply', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ brief: result, reply: replyText, editedKeys }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not apply reply.')
      const output = data as ApplyReplyOutput
      update(() => output.updatedResult)
      setReplySummary({
        appliedFields: output.appliedFields,
        skippedEdits: output.skippedEdits,
        answeredQuestionIds: output.answeredQuestionIds,
        engine: output.engine,
      })
      setClientReply('')
    } catch (e) {
      setReplyError(e instanceof Error ? e.message : 'Could not apply reply.')
    } finally {
      setApplyingReply(false)
    }
  }

  function applySkippedField(key: string, suggestedValue: string) {
    update((r) => ({
      ...r,
      sections: r.sections.map((s) => (s.key === key ? { ...s, value: suggestedValue, unsupportedLines: [] } : s)),
    }))
    setReplySummary((prev) =>
      prev ? { ...prev, skippedEdits: prev.skippedEdits.filter((item) => item.key !== key) } : prev,
    )
  }

  const body = includeBrief ? composeAll(result, branding) : composeQuestions(result, branding)
  const links = emailLinks(to, `A few questions about your ${result.projectType.toLowerCase()} project`, body)
  const validTo = to.trim() === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 className="font-serif text-2xl tracking-tight">Questions to put to the client</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Ranked by how much the answer changes the price or schedule. Edit, reorder or add your own.
          </p>
        </div>
        <CopyButton
          label="Copy Polite Client Reply"
          copiedLabel="Copied to clipboard!"
          getText={() => {
            const questions = result.questions.map((q) => q.question)
            const uncovered = result.requirements
              .filter((r) => r.status !== 'confirmed' && r.topic.trim())
              .filter((r) => !questions.some((q) => q.toLowerCase().includes(r.topic.toLowerCase())))
              .map((r) => `Could you clarify ${r.topic.toLowerCase()}? ${r.statement}`)
            const qs = [...questions, ...uncovered].map((q, i) => `${i + 1}. ${q}`).join('\n')
            const signoff = branding.studio.trim() ? `\n\nThanks,\n${branding.studio.trim()}` : '\n\nThanks!'
            return `Hi there,\n\nThanks for sharing your project details. I’d love to make sure I understand the scope before preparing a quote. Could you help me clarify a few things?\n\n${qs}${signoff}`
          }}
        />
      </div>

      <ol className="flex flex-col gap-3">
        {result.questions.map((q, i) => (
          <li key={q.id}>
            <Card className="group flex gap-3 p-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary font-serif text-sm text-primary-foreground">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <EditableText
                    label={`Question ${i + 1}`}
                    value={q.question}
                    onChange={(v) => update((r) => ({ ...r, questions: r.questions.map((x) => (x.id === q.id ? { ...x, question: v } : x)) }))}
                    className="font-medium"
                  />
                  {q.answered && <Badge tone="confirmed">Answered</Badge>}
                </div>
                {q.reason && <p className="text-sm text-muted-foreground">Why it matters: {q.reason}</p>}
              </div>
              <div className="flex shrink-0 flex-col gap-0.5">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded-md p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30" aria-label="Move up">
                  <ArrowUp className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => move(i, 1)}
                  disabled={i === result.questions.length - 1}
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary disabled:opacity-30"
                  aria-label="Move down"
                >
                  <ArrowDown className="size-4" />
                </button>
                <button
                  type="button"
                  onClick={() => update((r) => ({ ...r, questions: r.questions.filter((x) => x.id !== q.id) }))}
                  className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-risk"
                  aria-label="Remove question"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            </Card>
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => update((r) => ({ ...r, questions: [...r.questions, { id: crypto.randomUUID(), question: 'New question', reason: '' }] }))}
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <Plus className="size-4" aria-hidden /> Add question
      </button>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent">
            <MessageSquareReply className="size-4" aria-hidden />
          </span>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em]">Close the loop · Paste client reply</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              When the client replies, paste their message here to automatically update matching brief fields without overwriting your manual edits.
            </p>
          </div>
        </div>
        <textarea
          value={clientReply}
          onChange={(e) => setClientReply(e.target.value)}
          rows={3}
          maxLength={12000}
          aria-label="Client reply message"
          placeholder="e.g. Launch date is 15 April, budget is around ₹50,000. We will provide all photos and Priya will give final sign-off."
          className="resize-y rounded-xl border border-input bg-background/60 p-3 text-sm leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        />
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void applyClientReply()}
            disabled={applyingReply || clientReply.trim().length < 2}
            className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
          >
            {applyingReply ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
            {applyingReply ? 'Updating brief…' : 'Update brief from reply'}
          </button>
          <button
            type="button"
            onClick={() =>
              setClientReply(
                'Launch date is 15 April, budget is around ₹50,000, we have 6 pages (Home, About, Pricing, Contact, FAQ, Blog). We will provide the photos and Priya will handle final sign-off with 2 revision rounds.',
              )
            }
            className="rounded-full border border-border bg-card px-3 py-2 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            Try sample reply
          </button>
        </div>

        {replyError && (
          <p role="alert" className="text-sm text-risk">
            {replyError}
          </p>
        )}

        {replySummary && (
          <div role="status" className="flex flex-col gap-3 rounded-xl border border-border bg-secondary/40 p-4 text-sm">
            {replySummary.appliedFields.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <p className="flex items-center gap-1.5 font-medium text-confirmed">
                  <CheckCircle2 className="size-4" aria-hidden />
                  Updated {replySummary.appliedFields.length} brief field{replySummary.appliedFields.length > 1 ? 's' : ''}:
                </p>
                <ul className="flex flex-col gap-1 pl-5 text-xs text-muted-foreground">
                  {replySummary.appliedFields.map((f) => (
                    <li key={f.key} className="list-disc">
                      <strong className="text-foreground">{f.label}:</strong> {f.value}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p className="text-muted-foreground">No new brief fields matched that reply automatically — check your draft brief or add details manually.</p>
            )}

            {replySummary.skippedEdits.length > 0 && (
              <div className="flex flex-col gap-2 border-t border-border pt-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-unclear">
                  Preserved your manual edits
                </p>
                {replySummary.skippedEdits.map((s) => (
                  <div key={s.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-unclear/30 bg-card px-3 py-2 text-xs">
                    <div className="min-w-0 flex-1">
                      <span className="font-medium text-foreground">{s.label}</span> was kept as you edited it. Client wrote:{' '}
                      <span className="italic text-muted-foreground">“{s.suggestedValue}”</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => applySkippedField(s.key, s.suggestedValue)}
                      className="rounded-full border border-border bg-secondary px-2.5 py-1 text-xs font-medium hover:bg-primary hover:text-primary-foreground"
                    >
                      Apply anyway
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card className="flex flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary">
            <Mail className="size-4" aria-hidden />
          </span>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-[0.16em]">Send it to the client</h3>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Your own email app opens with the questions already written. Nothing is sent from BriefReady.
            </p>
          </div>
        </div>
        <label className="flex flex-col gap-1 text-sm">
          <span className="sr-only">Client email</span>
          <input
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            placeholder="client@theircompany.com (optional)"
            aria-invalid={!validTo}
            className="rounded-full border border-input bg-background/60 px-4 py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/30 aria-invalid:border-risk"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={includeBrief} onChange={(e) => setIncludeBrief(e.target.checked)} className="size-4 accent-[var(--primary)]" />
          Include the draft brief below the questions
        </label>
        <div className="flex flex-wrap gap-2">
          <a
            href={validTo ? links.mailto : undefined}
            aria-disabled={!validTo}
            className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 aria-disabled:opacity-50"
          >
            <Send className="size-4" aria-hidden /> Open my email app
          </a>
          <a
            href={validTo ? links.gmail : undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!validTo}
            className="inline-flex items-center rounded-full border border-border bg-card px-4 py-2.5 text-sm font-medium hover:bg-secondary aria-disabled:opacity-50"
          >
            Gmail
          </a>
          <a
            href={validTo ? links.outlook : undefined}
            target="_blank"
            rel="noreferrer"
            aria-disabled={!validTo}
            className="inline-flex items-center rounded-full border border-border bg-card px-4 py-2.5 text-sm font-medium hover:bg-secondary aria-disabled:opacity-50"
          >
            Outlook
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <CopyButton label="Copy questions" variant="outline" getText={() => composeQuestions(result, branding)} />
          <CopyButton label="Copy questions + brief" variant="outline" getText={() => composeAll(result, branding)} />
        </div>
        <p className="text-xs text-muted-foreground">
          {links.trimmed
            ? 'This email is long, so the email-app version is trimmed — the copy buttons carry the full text.'
            : 'Works with Gmail, Outlook or Apple Mail.'}
        </p>
      </Card>
    </div>
  )
}
