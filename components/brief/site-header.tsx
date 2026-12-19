import { FileCheck2 } from 'lucide-react'
import { ThemeToggle } from '@/components/theme-toggle'
import { GuideButton } from './how-it-works'

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/85 backdrop-blur">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3 md:px-8">
        <a href="/" className="flex items-center gap-2.5">
          <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <FileCheck2 className="size-5" aria-hidden />
          </span>
          <span className="font-serif text-2xl tracking-tight">BriefReady</span>
        </a>
        <div className="flex items-center gap-2.5">
          <span className="hidden items-center gap-2 rounded-full border border-emerald-500/15 bg-emerald-500/5 px-3 py-1 text-xs font-medium text-foreground sm:inline-flex">
            <span className="status-live-dot size-1.5" aria-hidden />
            <span>⚡ Instant brief <span className="text-muted-foreground">• No login</span></span>
          </span>
          <GuideButton />
          <ThemeToggle />
        </div>
      </div>
    </header>
  )
}
