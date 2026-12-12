'use client'

import { useState } from 'react'
import { Loader2, ShieldCheck } from 'lucide-react'
import type { Branding, BriefResult, ChangeVerdict } from '@/lib/brief-types'
import { composeBrief } from '@/lib/compose'
import { Badge, Card, CopyButton, EditableText, Quote } from './primitives'

interface Check extends ChangeVerdict {
  id: string
  request: string
}

const VERDICT = {
  in_scope: { tone: 'confirmed' as const, label: 'In scope' },
  out_of_scope: { tone: 'high' as const, label: 'Out of scope' },
  needs_discussion: { tone: 'unclear' as const, label: 'Needs discussion' },
}

const EXAMPLES = ['Can you also add a blog?', 'Could the pricing page have a monthly/yearly toggle?', 'We’d like it in Hindi as well.']

export function ChangeRequestTab({ result, branding }: { result: BriefResult; branding: Branding }) {
  const [request, setRequest] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checks, setChecks] = useState<Check[]>([])

  async function check() {
    const text = request.trim()
    if (text.length < 3) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/change-request', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ brief: composeBrief(result, branding), request: text, studio: branding.studio }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Something went wrong.')
      setChecks((c) => [{ id: crypto.randomUUID(), request: text, ...data }, ...c])
      setRequest('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h3 className="font-serif text-2xl tracking-tight">Change-request guard</h3>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
          When the client asks for something new, check it against the brief you agreed — and get a polite reply ready.
        </p>
      </div>

      <Card className="flex flex-col gap-3 p-5">
        <label htmlFor="change" className="text-sm font-medium">
          The client wants…
        </label>
        <textarea
          id="change"
          value={request}
          onChange={(e) => setRequest(e.target.value)}
          rows={3}
          maxLength={4000}
          placeholder="Paste their new message or describe the request."
          className="resize-y rounded-xl border border-input bg-background/60 p-3 leading-relaxed outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
        />
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" onClick={() => setRequest(ex)} className="rounded-full border border-border bg-card px-3 py-1 text-xs text-muted-foreground hover:bg-secondary hover:text-foreground">
              {ex}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={check}
          disabled={loading || request.trim().length < 3}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <ShieldCheck className="size-4" aria-hidden />}
          Check against the brief
        </button>
        {error && (
          <p role="alert" className="text-sm text-risk">
            {error}
          </p>
        )}
      </Card>

      {checks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No requests checked yet.</p>
      ) : (
        <ul className="flex flex-col gap-4" aria-live="polite">
          {checks.map((c) => (
            <li key={c.id}>
              <Card className="flex flex-col gap-3 p-5">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={VERDICT[c.verdict].tone}>{VERDICT[c.verdict].label}</Badge>
                  <span className="text-sm text-muted-foreground">“{c.request}”</span>
                </div>
                <p className="leading-relaxed">{c.reasoning}</p>
                {c.matched && <Quote tone={c.verdict === 'in_scope' ? 'confirmed' : 'unclear'}>{c.matched}</Quote>}
                <div className="rounded-xl bg-secondary/60 p-3">
                  <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Suggested reply</p>
                  <EditableText
                    label="Suggested reply"
                    value={c.reply}
                    onChange={(v) => setChecks((all) => all.map((x) => (x.id === c.id ? { ...x, reply: v } : x)))}
                  />
                </div>
                <CopyButton label="Copy reply" variant="outline" className="w-fit" getText={() => c.reply} />
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
