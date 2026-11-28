import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { courses, enrollments } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, notFound, unauthorized } from "@/lib/mobile/auth"
import { ownedEnrollments, priceOf } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({ courseId: z.string().uuid() })

/** التسجيل في دورة مجانية (نفس enrollAction في الموقع) */
export const POST = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError("validation_failed", "الدورة غير صحيحة.", 422)

  const course = await db.query.courses.findFirst({
    where: and(eq(courses.id, parsed.data.courseId), eq(courses.isPublished, true), eq(courses.isApproved, true)),
  })
  if (!course) return notFound("الدورة")
  if (!priceOf(course).isFree) return apiError("not_entitled", "هذه الدورة مدفوعة.", 403)

  const existing = await db.query.enrollments.findFirst({
    where: and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id)),
  })
  if (!existing) {
    await db.insert(enrollments).values({ userId: user.id, courseId: course.id, status: "active", progress: 0, completedLessons: [] })
  } else if (existing.status !== "active") {
    await db.update(enrollments).set({ status: "active", updatedAt: new Date() }).where(eq(enrollments.id, existing.id))
  }

  const owned = await ownedEnrollments(user)
  return NextResponse.json({ items: owned.map((o) => o.course.id) })
})
