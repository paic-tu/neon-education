"use client"

import { useActionState, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, Clock3, LockKeyhole } from "lucide-react"
import { eraProjects } from "@/lib/era-projects"
import { submitEraVote } from "@/lib/actions/era-vote"
import { Button } from "@/components/ui/button"
import { EraVoteConfirmation } from "@/components/era-vote-confirmation"

type Id = (typeof eraProjects)[number]["id"]

export function EraBallot({ ar, signedIn, loginHref, initial, name, remainingMs, pollOpen }: {
  ar: boolean; signedIn: boolean; loginHref: string; initial: string; name: string; remainingMs: number | null; pollOpen: boolean
}) {
  const router = useRouter()
  const [state, action, pending] = useActionState(submitEraVote, initial)
  useEffect(() => {
    if (state === "saved" || pending) return
    const sync = () => { if (!document.hidden) router.refresh() }
    const interval = setInterval(sync, 15000)
    document.addEventListener("visibilitychange", sync)
    return () => { clearInterval(interval); document.removeEventListener("visibilitychange", sync) }
  }, [router, state, pending])
  const [seconds, setSeconds] = useState(remainingMs == null ? null : Math.ceil(remainingMs / 1000))
  useEffect(() => {
    if (remainingMs == null) { setSeconds(null); return }
    const end = Date.now() + remainingMs
    const tick = () => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setSeconds(left)
      if (!left) clearInterval(timer)
    }
    const timer = setInterval(tick, 500)
    tick()
    document.addEventListener("visibilitychange", tick)
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick) }
  }, [remainingMs])
  const [selected, select] = useState<Id | null>(null)
  const [fullName, setFullName] = useState(name)
  const t = (a: string, e: string) => ar ? a : e
  if (state === "saved") return <EraVoteConfirmation ar={ar} />
  const done = state === "duplicate"
  const closed = !pollOpen || state === "closed" || seconds === 0
  const canVote = signedIn && !done && !closed && state !== "unauthorized"
  return <form action={action} className="mt-9 space-y-6">
    <section aria-label={t("توقيت التصويت", "Voting schedule")} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-card p-5">
      <span className="flex items-center gap-2 font-semibold"><Clock3 className="size-5 text-primary" aria-hidden="true" />{t("توقيت التصويت", "Voting schedule")}</span>
      {seconds !== null && !closed ? <span className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-muted-foreground">{t("الوقت المتبقي", "Time remaining")}</span>
        <bdi dir="ltr" role="timer" className="font-mono text-2xl font-bold tabular-nums text-primary">{[Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map(n => String(n).padStart(2, "0")).join(":")}</bdi>
      </span> : <span className="text-sm text-muted-foreground">{closed ? t("التصويت مغلق حاليًا.", "Voting is currently closed.") : t("التصويت مفتوح بدون وقت إغلاق محدد.", "Voting is open with no scheduled closing time.")}</span>}
    </section>
    {!canVote && <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-card p-5">
      <div role="status"><p className="font-bold">{done ? t("سبق أن سجّلت صوتك.", "You have already voted.")
        : closed ? t("التصويت مغلق حاليًا.", "Voting is currently closed.") : t("التصويت يتطلب تسجيل الدخول.", "Sign in to cast a vote.")}</p>
      <p className="mt-1 text-sm text-muted-foreground">{done ? t("شكرًا لمساهمتك في دعم المواهب والابتكارات التقنية.", "Thank you for supporting tech talent and innovation.") : t("تقدر تتعرّف على جميع المشاريع أدناه.", "Explore all the participating projects below.")}</p></div>
      {(!signedIn || state === "unauthorized") && <Button asChild><Link href={loginHref}><LockKeyhole aria-hidden="true" />{t("تسجيل الدخول", "Sign in")}</Link></Button>}
    </section>}
    <fieldset disabled={pending}><legend className="text-2xl font-bold">{t("المشاريع المشاركة", "Participating projects")}</legend>
      <p className="mb-5 mt-1 text-sm text-muted-foreground">{canVote ? t("اقرأ تفاصيل المشاريع، ثم اختر بطاقة واحدة وأكّد صوتك أدناه.", "Read the project profiles, select one card, then confirm your vote below.") : t("سبعة مشاريع تتنافس على جائزة الجمهور.", "Seven projects competing for the audience award.")}</p>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{eraProjects.map(({ id, number, name, description, icon: Icon }) => {
        const Card = canVote ? "label" : "article"
        const checked = canVote && selected === id
        return <Card key={id} className={`relative flex min-w-0 rounded-2xl p-px ${checked ? "bg-gradient-to-br from-violet-600 via-blue-600 to-teal-600 shadow-[0_0_18px_rgba(139,92,246,0.24)] dark:from-violet-400 dark:via-blue-400 dark:to-teal-300" : "bg-violet-200 shadow-sm dark:bg-violet-400/25"} ${canVote ? "cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-4 has-[:focus-visible]:outline-ring motion-safe:transition-transform motion-safe:duration-200 motion-safe:hover:-translate-y-1" : ""}`}>
          {canVote && <input type="radio" role="radio" aria-checked={checked} name="project" value={id} required checked={checked} onChange={() => select(id)}
            aria-labelledby={`title-${id}`} aria-describedby={`desc-${id}`} className="sr-only" />}
          <span className="flex w-full flex-col items-start rounded-[15px] bg-card p-5 sm:p-6 dark:bg-[#17152b]/95">
            <span className="mb-4 flex w-full items-center gap-3">
              <span className="rounded-xl border border-violet-200 bg-violet-50 p-2.5 text-violet-700 dark:border-violet-300/20 dark:bg-violet-300/10 dark:text-violet-200"><Icon size={22} aria-hidden="true" /></span>
              <span dir="ltr" className="font-mono text-xs font-semibold tracking-[0.22em] text-teal-800 dark:text-teal-300">{number}</span>
              {canVote && <span aria-hidden="true" className={`ms-auto grid size-6 place-items-center rounded-full border ${checked ? "border-teal-700 bg-teal-700 text-white dark:border-teal-300 dark:bg-teal-300 dark:text-slate-950" : "border-slate-500 dark:border-violet-300/45"}`}>{checked && <Check size={15} strokeWidth={3} />}</span>}
            </span>
            <bdi id={`title-${id}`} className="text-xl font-bold text-card-foreground">{name}</bdi>
            <span id={`desc-${id}`} className="mt-2 line-clamp-3 text-sm leading-7 text-slate-600 dark:text-slate-300">{description[ar ? "ar" : "en"]}</span>
          </span>
        </Card>
      })}</div>
    </fieldset>
    {canVote && <section className="space-y-4 rounded-2xl border bg-card p-6">
      <h2 className="text-xl font-bold">{t("تأكيد التصويت", "Confirm your vote")}</h2>
      <p className="text-sm text-muted-foreground" aria-live="polite">{selected ? <>{t("اختيارك: ", "Your choice: ")}<bdi>{eraProjects.find(p => p.id === selected)?.name}</bdi></> : t("لم تختر مشروعًا بعد.", "No project selected yet.")}</p>
      <label className="block font-semibold">{t("الاسم الكامل", "Full name")}
        <input name="fullName" required maxLength={120} value={fullName} onChange={e => setFullName(e.target.value)} autoComplete="name" className="mt-2 block w-full rounded-lg border bg-background p-3 sm:max-w-md" /></label>
      {state && <p role="alert">{state === "invalid" ? t("اكتب اسمك الكامل واختر مشروعًا واحدًا.", "Enter your full name and select one project.") : t("تعذّر تسجيل صوتك. حاول مجددًا.", "Could not record your vote. Try again.")}</p>}
      <Button disabled={pending || !selected} className="w-full sm:w-auto" type="submit">{pending ? t("جارٍ الإرسال…", "Submitting…") : t("إرسال التصويت", "Submit vote")}</Button>
    </section>}
  </form>
}
