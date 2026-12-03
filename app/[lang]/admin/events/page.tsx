import { requireEventUser } from "@/lib/events"
import { EventDesk } from "@/components/event-desk"
import { NeonEraRegistrations } from "@/components/admin/neon-era-registrations"
import type { Metadata } from "next"

export const metadata: Metadata = { robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

export default async function AdminEventsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  await requireEventUser(true)
  return <>
    <NeonEraRegistrations lang={lang} />
    <EventDesk lang={lang} />
  </>
}
