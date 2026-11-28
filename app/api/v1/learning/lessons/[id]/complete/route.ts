import { NextResponse } from "next/server"
import { and, count, eq } from "drizzle-orm"
import { nanoid } from "nanoid"
import { db } from "@/lib/db"
import { certificates, courses, enrollments, lessons } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, notFound, unauthorized } from "@/lib/mobile/auth"
import { ownsCourse } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

/** إكمال درس: يحدّث التقدم، ويصدر الشهادة تلقائيًا عند 100% (نفس منطق الموقع) */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  const user = await getMobileUser(req)
  if (!user) return unauthorized()

  const lesson = await db.query.lessons.findFirst({ where: eq(lessons.id, id), with: { module: true } })
  if (!lesson) return notFound("الدرس")
  const courseId = lesson.courseId ?? lesson.module?.courseId
  const course = courseId ? await db.query.courses.findFirst({ where: eq(courses.id, courseId) }) : null
  if (!course) return notFound("الدورة")
  if (!(await ownsCourse(user, course))) return apiError("not_entitled", "سجّل في الدورة أولًا.", 403)

  const where = and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id))
  const enrollment = await db.query.enrollments.findFirst({ where })
  if (!enrollment) return apiError("not_entitled", "سجّل في الدورة أولًا.", 403)

  const done = new Set<string>((enrollment.completedLessons as string[] | null) ?? [])
  done.add(id)
  const totalRows = await db.select({ c: count() }).from(lessons).where(eq(lessons.courseId, course.id))
  const total = Math.max(1, Number(totalRows[0]?.c ?? 1))
  const progress = Math.min(100, Math.round((done.size / total) * 100))

  await db.update(enrollments).set({
    completedLessons: [...done],
    progress,
    lastAccessedAt: new Date(),
    updatedAt: new Date(),
    ...(progress === 100 && !enrollment.completedAt ? { completedAt: new Date() } : {}),
  }).where(where)

  let certificateId: string | null = null
  if (progress === 100) {
    const existing = await db.query.certificates.findFirst({
      where: and(eq(certificates.userId, user.id), eq(certificates.courseId, course.id)),
    })
    if (existing) {
      certificateId = existing.certificateNumber
    } else {
      const number = `NEON-${nanoid(10).toUpperCase()}`
      await db.insert(certificates).values({
        userId: user.id,
        courseId: course.id,
        certificateNumber: number,
        titleEn: `${course.titleEn} Certificate`,
        titleAr: `شهادة ${course.titleAr}`,
        status: "issued",
        issuedAt: new Date(),
      })
      certificateId = number
    }
  }

  return NextResponse.json({ progress: progress / 100, completedLessons: done.size, totalLessons: total, certificateId })
})
