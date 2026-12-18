'use client'

import { useEffect, useMemo, useRef } from 'react'
import { findQuote, segmentText, type HighlightSpan } from '@/lib/quotes'
import type { BriefResult } from '@/lib/brief-types'
import { cn } from '@/lib/utils'

const MARK = {
  confirmed: 'bg-confirmed/12 underline decoration-confirmed/60 decoration-2 underline-offset-4',
  unclear: 'bg-unclear/20 rounded-sm',
  risk: 'bg-risk/12 underline decoration-risk decoration-wavy decoration-1 underline-offset-4',
}

export function OriginalRequest({ result, activeRequirementId, onActivate }: { result: BriefResult; activeRequirementId: string | null; onActivate: (id: string | null) => void }) {
  const quoteRefs = useRef<Record<string, HTMLElement | null>>({})
  const segments = useMemo(() => {
    const spans: HighlightSpan[] = []
    for (const r of result.requirements) {
      if (!r.quote || r.status === 'missing') continue
      const m = findQuote(result.sourceText, r.quote)
      if (m) spans.push({ id: r.id, start: m.start, end: m.end, kind: r.status === 'confirmed' ? 'confirmed' : 'unclear', label: `${r.status}: ${r.topic}` })
    }
    for (const r of result.risks) {
      if (!r.quote) continue
      const m = findQuote(result.sourceText, r.quote)
      if (m && r.level === 'high') spans.push({ start: m.start, end: m.end, kind: 'risk', label: `Risk: ${r.label}` })
    }
    return segmentText(result.sourceText, spans)
  }, [result])

  useEffect(() => {
    if (!activeRequirementId) return
    const el = quoteRefs.current[activeRequirementId]
    if (!el) return
    const rect = el.getBoundingClientRect()
    if (rect.top < 96 || rect.bottom > window.innerHeight - 24) el.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }, [activeRequirementId])

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5">
      <div className="flex items-center justify-between">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Original request</p>
        <p className="text-xs text-muted-foreground">Read-only</p>
      </div>
      {result.hasTranscript && (
        <p className="rounded-xl border border-unclear/30 bg-unclear/10 px-3 py-2 text-xs leading-relaxed text-foreground">
          Quotes from files and voice notes are matched against the transcript below — compare with your original recording or file.
        </p>
      )}
      <p className="whitespace-pre-wrap font-serif text-[17px] leading-relaxed">
        {segments.map((s, i) =>
          s.kind ? (
            <mark
              key={i}
              ref={(el) => { if (s.id) quoteRefs.current[s.id] = el }}
              title={s.label}
              onMouseEnter={() => s.id && onActivate(s.id)}
              onMouseLeave={() => s.id && onActivate(null)}
              onFocus={() => s.id && onActivate(s.id)}
              onClick={() => s.id && onActivate(s.id)}
              tabIndex={s.id ? 0 : undefined}
              className={cn('-mx-0.5 box-decoration-clone rounded-sm px-0.5 text-foreground transition-all duration-200', s.id && 'cursor-pointer', MARK[s.kind], s.id && activeRequirementId === s.id && 'animate-quote-pulse rounded-sm ring-2 ring-accent/70')}
            >
              {s.text}
            </mark>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 border-t border-border pt-3 text-xs text-muted-foreground" aria-label="Highlight legend">
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-confirmed/25" aria-hidden /> Confirmed
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-unclear/35" aria-hidden /> Unclear wording
        </li>
        <li className="flex items-center gap-1.5">
          <span className="h-2.5 w-4 rounded-sm bg-risk/25" aria-hidden /> High scope risk
        </li>
      </ul>
    </div>
  )
}
