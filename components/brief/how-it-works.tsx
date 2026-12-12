import { ArrowDown, ArrowRight, ClipboardPaste, MessageCircleQuestion, PenLine, ScanSearch, Send } from 'lucide-react'
import { Fragment } from 'react'

const STEPS = [
  { icon: ClipboardPaste, title: 'Paste it raw', body: 'Email, WhatsApp, a screenshot or a voice note — exactly as it arrived.' },
  { icon: ScanSearch, title: 'Audit the words', body: 'Each point is sorted into confirmed, unclear or missing — tied to a quote.' },
  { icon: PenLine, title: 'Edit the draft', body: 'Fix any line of the brief and tick off the deliverables checklist.' },
  { icon: MessageCircleQuestion, title: 'Ask, don’t assume', body: 'Ranked questions ready to send, so gaps are closed before quoting.' },
  { icon: Send, title: 'Agree the scope', body: 'Share a read-only brief for approval, then check every change request.' },
]

export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="mx-auto max-w-7xl px-4 py-14 md:px-8">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">How it works</p>
      <h2 id="how-title" className="mt-2 font-serif text-3xl tracking-tight text-balance md:text-4xl">
        Five steps from <em className="text-accent">“can you build…”</em> to an agreed scope.
      </h2>
      <ol className="mt-8 flex flex-col items-stretch gap-2 lg:flex-row lg:items-center">
        {STEPS.map((step, i) => (
          <Fragment key={step.title}>
            <li className="flex flex-1 flex-col gap-3 rounded-2xl border border-border bg-card p-5">
              <div className="flex items-center justify-between">
                <span className="flex size-10 items-center justify-center rounded-xl bg-secondary text-foreground">
                  <step.icon className="size-5" aria-hidden />
                </span>
                <span className="font-serif text-lg italic text-muted-foreground">Step {i + 1}</span>
              </div>
              <h3 className="font-semibold">{step.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
            {i < STEPS.length - 1 && (
              <li aria-hidden className="flex shrink-0 justify-center text-accent">
                <ArrowDown className="size-5 lg:hidden" />
                <ArrowRight className="hidden size-5 lg:block" />
              </li>
            )}
          </Fragment>
        ))}
      </ol>
    </section>
  )
}
