"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Check, House } from "lucide-react"
import { Button } from "@/components/ui/button"

export function EraVoteConfirmation({ ar }: { ar: boolean }) {
  const router = useRouter()
  const home = ar ? "/ar" : "/en"
  const title = useRef<HTMLHeadingElement>(null)
  const [seconds, setSeconds] = useState(10)

  useEffect(() => {
    title.current?.focus({ preventScroll: true })
    title.current?.closest("section")?.scrollIntoView({ block: "center" })
  }, [])

  useEffect(() => {
    if (!seconds) { router.replace(home); return }
    const timer = window.setInterval(() => {
      if (!document.hidden) setSeconds(s => Math.max(0, s - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [seconds, router, home])

  return <section aria-labelledby="vote-confirmed" className="mx-auto mt-8 max-w-2xl scroll-mt-24 rounded-3xl bg-gradient-to-br from-violet-400 via-blue-400 to-teal-400 p-px shadow-lg">
    <div className="flex flex-col items-center rounded-[23px] bg-card px-6 py-10 text-center text-card-foreground sm:p-14">
      <span className="grid size-20 place-items-center rounded-full bg-teal-50 text-teal-700 ring-8 ring-teal-500/10 dark:bg-teal-950 dark:text-teal-300"><Check size={42} strokeWidth={2.5} aria-hidden="true" /></span>
      <bdi className="mt-7 text-xs font-bold tracking-[0.22em] text-muted-foreground">NEON ERA</bdi>
      <h2 id="vote-confirmed" ref={title} tabIndex={-1} className="mt-3 text-4xl font-bold outline-none sm:text-5xl">{ar ? "تم التصويت" : "Vote recorded"}</h2>
      <p className="mt-4 leading-7 text-muted-foreground">{ar ? "تم تسجيل صوتك بنجاح! شكرًا لمساهمتك في دعم المواهب والابتكارات التقنية." : "Your vote has been recorded. Thank you for supporting tech talent and innovation."}</p>
      <Button asChild size="lg" className="mt-8 w-full rounded-xl sm:w-auto"><Link href={home} replace><House aria-hidden="true" />{ar ? "الصفحة الرئيسية" : "Home page"}</Link></Button>
      <p className="mt-4 text-sm text-muted-foreground">{ar ? `الانتقال التلقائي إلى الرئيسية خلال ${seconds} ثوانٍ.` : `Returning home in ${seconds} seconds.`}</p>
    </div>
  </section>
}
