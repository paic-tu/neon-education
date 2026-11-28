import { NextResponse } from "next/server"
import { getMobileUser, handler, unauthorized } from "@/lib/mobile/auth"
import { ar, courseModulesWithLessons, lessonCounts, ownedEnrollments, publishedCourses, toCourseSummary } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

/** كل بيانات الشاشة الرئيسية في طلب واحد */
export const GET = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()

  const [owned, catalog] = await Promise.all([ownedEnrollments(user), publishedCourses()])
  const counts = await lessonCounts(catalog.map((c) => c.id).concat(owned.map((o) => o.course.id)))
  const ownedIds = new Set(owned.map((o) => o.course.id))

  // متابعة التعلّم: آخر دورة غير مكتملة
  let continueLearning: any = null
  const active = owned.find((o) => (o.enrollment.progress ?? 0) < 100)
  if (active) {
    const mods = await courseModulesWithLessons(active.course.id)
    const done = new Set<string>(active.enrollment.completedLessons || [])
    const all = mods.flatMap((m: any) => m.lessons.map((l: any) => ({ ...l, moduleTitle: ar(m.titleAr, m.titleEn) })))
    const nextIdx = all.findIndex((l: any) => !done.has(l.id))
    const next = all[nextIdx === -1 ? all.length - 1 : nextIdx]
    const progress = (active.enrollment.progress ?? 0) / 100
    continueLearning = {
      course: toCourseSummary(active.course, { lessonsCount: all.length, owned: true, progress }),
      progress,
      completedLessons: done.size,
      totalLessons: all.length,
      nextLesson: next
        ? { id: next.id, title: ar(next.titleAr, next.titleEn), durationSec: (next.durationMinutes ?? 0) * 60, isFree: Boolean(next.isPreview), moduleTitle: next.moduleTitle }
        : null,
      lastActivityAt: active.enrollment.lastAccessedAt ?? null,
    }
  }

  // نشاط الأسبوع (من آخر وصول للدورات)، من السبت للجمعة
  const now = new Date()
  const startOfWeek = new Date(now)
  startOfWeek.setHours(0, 0, 0, 0)
  startOfWeek.setDate(now.getDate() - ((now.getDay() + 1) % 7))
  const activeDays = Array(7).fill(false)
  for (const o of owned) {
    const t = o.enrollment.lastAccessedAt ? new Date(o.enrollment.lastAccessedAt) : null
    if (t && t >= startOfWeek) activeDays[(t.getDay() + 1) % 7] = true
  }
  const prefs = (user.preferences as any)?.mobile?.onboarding
  const hour = Number(new Intl.DateTimeFormat("en", { hour: "numeric", hour12: false, timeZone: "Asia/Riyadh" }).format(now))

  const notOwned = catalog.filter((c) => !ownedIds.has(c.id))
  const summaries = notOwned.map((c) => toCourseSummary(c, { lessonsCount: counts.get(c.id) }))

  return NextResponse.json({
    greeting: hour < 12 ? "صباح الخير" : "مساء الخير",
    continueLearning,
    week: { goalDays: prefs?.weeklyDays ?? 3, activeDays, minutes: 0 },
    recommended: summaries.slice(0, 6),
    careerPaths: summaries.slice(6, 9),
  })
})
