'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, ClipboardPaste, PenLine, ScanSearch, X } from 'lucide-react'

export const STEPS = [
  { icon: ClipboardPaste, title: 'Add the request', body: 'Paste the client’s message, upload a file, or record a voice note.' },
  { icon: ScanSearch, title: 'Clarify what is missing', body: 'Review verified quotes, edit the draft, and copy follow-up questions.' },
  { icon: PenLine, title: 'Review and share', body: 'Download or print the brief, or create a read-only approval link.' },
]

export function GuideButton() {
  const [open, setOpen] = useState(false)
  const closeButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeButtonRef.current?.focus()
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
      if (e.key !== 'Tab') return
      const items = Array.from(document.querySelectorAll<HTMLElement>('#guide-dialog button:not([disabled])'))
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.overflow = previousOverflow
      previousFocus?.focus()
    }
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls="guide-dialog"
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
              id="guide-dialog"
              aria-modal="true"
              aria-labelledby="guide-title"
              className="max-h-[85dvh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-border bg-card p-6 text-card-foreground shadow-xl md:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">How it works</p>
                  <h2 id="guide-title" className="mt-1.5 font-serif text-2xl tracking-tight text-balance md:text-3xl">
                    Three steps from <em className="text-accent">request</em> to a client-ready brief.
                  </h2>
                  <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">BriefReady separates the client’s words from unclear details, then gives you a brief to review before sharing.</p>
                </div>
                <button
                  type="button"
                  ref={closeButtonRef}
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
                        <span className="font-serif text-sm italic text-accent">0{i + 1}</span>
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
