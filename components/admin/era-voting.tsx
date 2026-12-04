"use client"

import { useEffect, useRef, useState } from "react"
import { getEraVoteReport, setEraVoteOpen } from "@/lib/actions/era-vote"
import { Button } from "@/components/ui/button"

export function EraVoting({ initial, ar }: { initial: Awaited<ReturnType<typeof getEraVoteReport>>; ar: boolean }) {
  const [data, setData] = useState(initial)
  const [busy, setBusy] = useState(false)
  const [minutes, setMinutes] = useState("")
  const [error, setError] = useState(false)
  const version = useRef(0)
  const t = (a: string, e: string) => ar ? a : e
  useEffect(() => {
    if (busy) return
    let active = true
    let loading = false
    const timer = setInterval(async () => {
      if (document.hidden || loading) return
      loading = true
      const seq = version.current
      try { const next = await getEraVoteReport(); if (active && seq === version.current) { setData(next); setError(false) } }
      catch { if (active) setError(true) } finally { loading = false }
    }, 3000)
    return () => { active = false; clearInterval(timer) }
  }, [busy])
  async function toggle() {
    version.current++
    setBusy(true)
    try { setData(await setEraVoteOpen(!data.open, data.open || !minutes ? null : Number(minutes))); setError(false) }
    catch { setError(true) } finally { setBusy(false) }
  }
  const csv = "\uFEFF" + [["Project", "Votes", "Percent", "Winner"], ...data.items.map(p => [p.name, p.votes, p.percent, data.winners.includes(p.name) ? "Yes" : "No"])].map(row => row.join(",")).join("\r\n")
  return <section dir={ar ? "rtl" : "ltr"} className="max-w-3xl space-y-5 rounded-2xl border bg-card p-6">
    <h1 className="text-2xl font-bold">{t("جائزة افضل مشروع", "Best Project Award")} · NEON ERA</h1>
    <p>{data.open ? t("التصويت مفتوح", "Voting is open") : t("التصويت مغلق", "Voting is closed")} · {t("إجمالي الأصوات", "Total votes")}: {data.total}</p>
    <form onSubmit={e => { e.preventDefault(); void toggle() }} className="space-y-3">
      {!data.open && <label className="block font-medium">{t("مدة التصويت بالدقائق (اختياري)", "Voting duration in minutes (optional)")}
        <input type="number" min={1} max={1440} step={1} value={minutes} disabled={busy} onChange={e => setMinutes(e.target.value)} placeholder={t("مثال: 15", "Example: 15")} className="mt-2 block w-48 rounded-lg border bg-background p-2" />
        <span className="mt-1 block text-sm font-normal text-muted-foreground">{t("من دقيقة إلى 24 ساعة بدءًا من لحظة الفتح. اتركها فارغة للإغلاق اليدوي.", "From one minute to 24 hours after opening. Leave blank for manual closing.")}</span>
      </label>}
      {data.open && data.deadline !== null && <p>{t("يغلق التصويت في: ", "Voting closes at: ")}<bdi>{new Date(data.deadline).toLocaleString(ar ? "ar-SA" : "en-GB", { timeZone: "Asia/Riyadh", timeZoneName: "short" })}</bdi></p>}
      <Button type="submit" disabled={busy}>{data.open ? t("إغلاق التصويت", "Close voting") : t("فتح التصويت", "Open voting")}</Button>
    </form>
    {error && <p role="alert">{t("تعذّر الاتصال. تحقق من حالة التصويت قبل المتابعة.", "Connection failed. Check poll status before continuing.")}</p>}
    <table className="w-full text-start tabular-nums"><thead><tr>{[t("المشروع","Project"), t("الأصوات","Votes"), t("النسبة","Share")].map(v => <th key={v} className="pb-2 text-start">{v}</th>)}</tr></thead>
      <tbody>{data.items.map(p => <tr key={p.id} className="border-t"><th className="py-3 text-start font-medium"><bdi>{p.name}</bdi></th><td>{p.votes}</td><td>{p.percent}%</td></tr>)}</tbody></table>
    {!data.open && <><p className="font-semibold">{data.winners.length === 0 ? t("لا توجد أصوات لتحديد الفائز.", "No votes to determine a winner.")
      : `${data.winners.length === 1 ? t("المشروع الفائز", "Winner") : t("تعادل في المركز الأول", "Tied for first")}: ${data.winners.join(" / ")}`}</p>
      <a download="neon-era-results.csv" className="text-primary underline" href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}>{t("تنزيل النتائج النهائية (CSV)", "Download final results (CSV)")}</a></>}
  </section>
}
