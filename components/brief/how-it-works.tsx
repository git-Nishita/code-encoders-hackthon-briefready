'use client'

import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, ClipboardPaste, MessageCircleQuestion, PenLine, ScanSearch, Send, X } from 'lucide-react'

export const STEPS = [
  { icon: ClipboardPaste, title: 'Paste it raw', body: 'Email, WhatsApp, a screenshot or a voice note — exactly as it arrived.' },
  { icon: ScanSearch, title: 'Audit the words', body: 'Each point is sorted into confirmed, unclear or missing — tied to a quote.' },
  { icon: PenLine, title: 'Edit the draft', body: 'Fix any line of the brief and tick off the deliverables checklist.' },
  { icon: MessageCircleQuestion, title: 'Ask, don’t assume', body: 'Ranked questions ready to send, so gaps are closed before quoting.' },
  { icon: Send, title: 'Agree the scope', body: 'Share a read-only brief for approval, then check every change request.' },
]

export function GuideButton() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open) return
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="How to use BriefReady"
        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <BookOpen className="size-3.5 text-accent" aria-hidden />
        <span className="sm:hidden">10 sec tour</span>
        <span className="hidden sm:inline">How it works in 10 seconds</span>
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
            onClick={(e) => {
              if (e.target === e.currentTarget) setOpen(false)
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="guide-title"
              className="max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-card p-6 text-card-foreground shadow-xl md:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">How it works</p>
                  <h2 id="guide-title" className="mt-1.5 font-serif text-2xl tracking-tight text-balance md:text-3xl">
                    Five steps from <em className="text-accent">“can you build…”</em> to an agreed scope.
                  </h2>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">The split pane keeps the client’s exact message on the left and the audit on the right. Hover any finding to trace it back to its words.</p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close guide"
                  className="rounded-full border border-border bg-background p-2 text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              <ol className="mt-6 flex flex-col gap-3">
                {STEPS.map((step, i) => (
                  <li key={step.title} className="flex items-start gap-3.5 rounded-2xl border border-border bg-background/60 p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground">
                      <step.icon className="size-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-serif text-sm italic text-accent">Step {i + 1}</span>
                        <span aria-hidden className="text-muted-foreground">·</span>
                        <h3 className="font-semibold">{step.title}</h3>
                      </div>
                      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="inline-flex items-center justify-center rounded-full bg-primary px-5 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Got it
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
