import type { Metadata } from 'next'
import { ClientReview } from '@/components/review/client-review'

export const metadata: Metadata = {
  title: 'Project brief for your review — BriefReady',
  robots: { index: false },
}

export default function ReviewPage() {
  return (
    <main className="min-h-dvh">
      <ClientReview />
    </main>
  )
}
