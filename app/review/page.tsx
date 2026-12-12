import type { Metadata } from 'next'
import { ClientReview } from '@/components/review/client-review'
import { ThemeToggle } from '@/components/theme-toggle'

export const metadata: Metadata = {
  title: 'Project brief for your review — BriefReady',
  robots: { index: false },
}

export default function ReviewPage() {
  return (
    <main className="min-h-dvh">
      <div className="mx-auto flex max-w-3xl justify-end px-4 pt-4">
        <ThemeToggle />
      </div>
      <ClientReview />
    </main>
  )
}
