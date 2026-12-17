import { requireEventUser } from "@/lib/events"
import { EventDesk } from "@/components/event-desk"
import { NeonEraRegistrations } from "@/components/admin/neon-era-registrations"
import type { Metadata } from "next"
import Link from "next/link"

export const metadata: Metadata = { robots: { index: false, follow: false } }
export const dynamic = "force-dynamic"

export default async function AdminEventsPage({ params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params
  await requireEventUser(true)
  return <>
    <Link className="mb-4 inline-block font-semibold text-primary underline" href={`/${lang}/admin/events/voting`}>{lang === "ar" ? "إدارة تصويت NEON ERA ونتائجه" : "Manage NEON ERA voting and results"}</Link>
    <NeonEraRegistrations lang={lang} />
    <EventDesk lang={lang} />
  </>
}
