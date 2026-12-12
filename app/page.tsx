import { SiteHeader } from '@/components/brief/site-header'
import { BriefApp } from '@/components/brief/brief-app'
import { SiteFooter } from '@/components/brief/site-footer'

export default function Page() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1 pb-14">
        <BriefApp />
      </main>
      <SiteFooter />
    </div>
  )
}
