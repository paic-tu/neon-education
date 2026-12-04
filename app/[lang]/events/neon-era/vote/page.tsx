import { Award } from "lucide-react"
import { sql } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { pollIsOpen } from "@/lib/era-vote"
import { EraBallot } from "@/components/era-ballot"
import { NavBar } from "@/components/nav-bar"

export const dynamic = "force-dynamic"

export default async function VotePage({ params }: { params: Promise<{lang: string}> }) {
  const ar = (await params).lang === "ar"
  const lang = ar ? "ar" : "en"
  const session = await auth()
  const { rows } = await db.execute(sql`SELECT ${pollIsOpen} AS is_open,
    extract(epoch from closes_at)*1000 AS deadline,
    extract(epoch from statement_timestamp())*1000 AS server_now, EXISTS(
    SELECT FROM neon_era_votes WHERE voter_id=${session?.user?.id ?? null}) AS voted FROM neon_era_poll WHERE id=1`)
  const state = rows[0]?.voted ? "duplicate" : rows[0]?.is_open ? "" : "closed"
  return <div className="relative z-10 min-h-screen"><NavBar />
    <main dir={ar ? "rtl" : "ltr"} className="mx-auto max-w-6xl px-4 pb-16 pt-28 sm:px-6">
      <header className="relative isolate overflow-hidden rounded-3xl border border-violet-200 bg-gradient-to-br from-white via-violet-50 to-cyan-50 p-6 text-foreground shadow-sm sm:p-12 dark:border-violet-400/20 dark:from-[#10172f] dark:via-[#26204b] dark:to-[#423078]">
        <div aria-hidden="true" className="pointer-events-none absolute -end-20 -top-32 -z-10 size-80 rounded-full border border-violet-200 ring-[32px] ring-violet-100/60 dark:border-cyan-200/20 dark:ring-white/5" />
        <p className="flex flex-wrap items-center gap-3 text-sm font-semibold text-violet-800 dark:text-cyan-100"><Award aria-hidden="true" size={20} /><bdi className="tracking-widest">NEON ERA</bdi><span aria-hidden="true">/</span>{ar ? "جائزة افضل مشروع" : "Best Project Award"}</p>
        <h1 className="my-4 text-3xl font-bold sm:text-5xl">{ar ? "صوّت لمشروعك المفضل!" : "Vote for your favorite project!"}</h1>
        <p className="max-w-2xl leading-8 text-slate-700 dark:text-violet-100">{ar ? "تعرّف على إبداعات المواهب التقنية المشاركة في NEON ERA وشارك في اختيار المشروع الفائز بجائزة الجمهور." : "Discover the tech talent at NEON ERA and help choose the audience award winner."}</p>
      </header>
      <EraBallot key={`${state}-${rows[0]?.deadline}`} ar={ar} initial={state} pollOpen={rows[0]?.is_open === true} signedIn={Boolean(session?.user?.id)} name={session?.user?.name ?? ""}
        remainingMs={rows[0]?.is_open && rows[0]?.deadline != null ? Number(rows[0].deadline) - Number(rows[0].server_now) : null}
        loginHref={`/${lang}/auth/login?callbackUrl=/${lang}/events/neon-era/vote`} />
    </main></div>
}
