'use client'

import { useState } from 'react'
import { ArrowDown, ArrowUp, Mail, Plus, Send, Trash2 } from 'lucide-react'
import type { Branding, BriefResult } from '@/lib/brief-types'
import { composeAll, composeQuestions, emailLinks } from '@/lib/compose'
import { Card, CopyButton, EditableText } from './primitives'

type Update = (fn: (r: BriefResult) => BriefResult) => void

export function QuestionsTab({ result, update, branding }: { result: BriefResult; update: Update; branding: Branding }) {
  const [to, setTo] = useState('')
  const [includeBrief, setIncludeBrief] = useState(true)

  const move = (index: number, dir: -1 | 1) =>
    update((r) => {
      const qs = [...r.questions]
      const target = index + dir
      if (target < 0 || target >= qs.length) return r
      ;[qs[index], qs[target]] = [qs[target], qs[index]]
      return { ...r, questions: qs }
    })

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
                <EditableText
                  label={`Question ${i + 1}`}
                  value={q.question}
                  onChange={(v) => update((r) => ({ ...r, questions: r.questions.map((x) => (x.id === q.id ? { ...x, question: v } : x)) }))}
                  className="font-medium"
                />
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
