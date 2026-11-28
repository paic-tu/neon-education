import { NextResponse } from "next/server"
import { getMobileUser, handler, unauthorized } from "@/lib/mobile/auth"
import { ar, courseModulesWithLessons, ownedEnrollments, toCourseSummary } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

/** «دوراتي»: كل الدورات المملوكة (من الموقع أو التطبيق) مع التقدم والدرس التالي */
export const GET = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()

  const owned = await ownedEnrollments(user)
  const items = await Promise.all(
    owned.map(async ({ enrollment, course }) => {
      const mods = await courseModulesWithLessons(course.id)
      const all = mods.flatMap((m: any) => m.lessons.map((l: any) => ({ ...l, moduleTitle: ar(m.titleAr, m.titleEn) })))
      const done = new Set<string>(enrollment.completedLessons || [])
      const next = all.find((l: any) => !done.has(l.id)) ?? null
      const progress = (enrollment.progress ?? 0) / 100
      return {
        course: toCourseSummary(course, { lessonsCount: all.length, owned: true, progress }),
        progress,
        completedLessons: done.size,
        totalLessons: all.length,
        nextLesson: next
          ? { id: next.id, title: ar(next.titleAr, next.titleEn), durationSec: (next.durationMinutes ?? 0) * 60, isFree: Boolean(next.isPreview), moduleTitle: next.moduleTitle }
          : null,
        lastActivityAt: enrollment.lastAccessedAt ?? null,
      }
    }),
  )
  return NextResponse.json({ items })
})
