import { SiteHeader } from '@/components/brief/site-header'
import { BriefApp } from '@/components/brief/brief-app'
import { HowItWorks } from '@/components/brief/how-it-works'
import { SiteFooter } from '@/components/brief/site-footer'

export default function Page() {
  return (
    <div className="min-h-dvh">
      <SiteHeader />
      <main>
        <BriefApp />
        <HowItWorks />
      </main>
      <SiteFooter />
    </div>
  )
}
