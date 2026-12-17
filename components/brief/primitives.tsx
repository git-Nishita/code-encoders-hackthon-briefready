'use client'

import { useState } from 'react'
import { Check, CircleDashed, CircleHelp, Copy, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

type Tone = 'confirmed' | 'unclear' | 'missing' | 'high' | 'medium' | 'low' | 'neutral'

const TONE: Record<Tone, string> = {
  confirmed: 'bg-confirmed/10 text-confirmed border-confirmed/25',
  unclear: 'bg-unclear/12 text-[color-mix(in_oklch,var(--unclear)_75%,black)] dark:text-unclear border-unclear/30',
  missing: 'bg-muted text-muted-foreground border-border',
  high: 'bg-risk/10 text-risk border-risk/25',
  medium: 'bg-unclear/12 text-[color-mix(in_oklch,var(--unclear)_75%,black)] dark:text-unclear border-unclear/30',
  low: 'bg-muted text-muted-foreground border-border',
  neutral: 'bg-muted text-muted-foreground border-border',
}

export function Badge({ tone, children, className }: { tone: Tone; children: React.ReactNode; className?: string }) {
  const Icon = tone === 'confirmed' ? Check : tone === 'unclear' ? CircleHelp : tone === 'missing' ? CircleDashed : tone === 'high' ? TriangleAlert : null
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider',
        TONE[tone],
        className,
      )}
    >
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  )
}

export function Quote({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'confirmed' | 'unclear' | 'risk' | 'neutral' }) {
  const border = { confirmed: 'border-confirmed/50', unclear: 'border-unclear/60', risk: 'border-risk/50', neutral: 'border-border' }[tone]
  return (
    <blockquote className={cn('border-l-2 pl-3 font-serif text-[15px] italic leading-relaxed text-muted-foreground', border)}>
      {'“'}
      {children}
      {'”'}
    </blockquote>
  )
}

export function EditableText({
  value,
  onChange,
  label,
  className,
  multiline = true,
}: {
  value: string
  onChange: (v: string) => void
  label: string
  className?: string
  multiline?: boolean
}) {
  return (
    <textarea
      aria-label={label}
      value={value}
      rows={1}
      onChange={(e) => onChange(multiline ? e.target.value : e.target.value.replace(/\n/g, ' '))}
      className={cn(
        'field-sizing-content w-full resize-none rounded-md bg-transparent px-1.5 py-1 -mx-1.5 leading-relaxed outline-none transition-colors hover:bg-secondary/70 focus-visible:bg-card focus-visible:ring-2 focus-visible:ring-ring/40',
        className,
      )}
    />
  )
}

export function CopyButton({
  getText,
  label,
  copiedLabel = 'Copied!',
  variant = 'solid',
  className,
  disabled = false,
}: {
  getText: () => string
  label: string
  copiedLabel?: string
  variant?: 'solid' | 'outline'
  className?: string
  disabled?: boolean
}) {
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  async function copy() {
    setCopied(false)
    setCopyFailed(false)
    const text = getText()
    let success = false
    try {
      await navigator.clipboard.writeText(text)
      success = true
    } catch {
      try {
        const ta = document.createElement('textarea')
        ta.value = text
        ta.setAttribute('readonly', '')
        ta.style.position = 'fixed'
        ta.style.opacity = '0'
        document.body.appendChild(ta)
        ta.select()
        success = document.execCommand('copy')
        ta.remove()
      } catch {
        success = false
      }
    }
    setCopyFailed(!success)
    if (!success) return
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }
  return (
    <button
      type="button"
      onClick={copy}
      disabled={disabled}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full px-4 py-2 text-sm font-medium transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        variant === 'solid'
          ? 'bg-primary text-primary-foreground hover:bg-primary/90'
          : 'border border-border bg-card text-foreground hover:bg-secondary',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{copied ? copiedLabel : copyFailed ? 'Copy failed' : label}</span>
    </button>
  )
}

export function SectionTitle({ children, count, dot }: { children: React.ReactNode; count?: number; dot?: string }) {
  return (
    <h3 className="flex items-center gap-2 text-base font-semibold">
      {dot && <span className={cn('size-2 rounded-full', dot)} aria-hidden />}
      {children}
      {count !== undefined && <span className="text-sm font-normal text-muted-foreground">{count}</span>}
    </h3>
  )
}

export function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn('rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(40,30,20,0.04)]', className)}>{children}</div>
}
