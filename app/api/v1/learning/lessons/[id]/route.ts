import { NextResponse } from "next/server"
import { and, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { courses, enrollments, lessons } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, notFound, unauthorized } from "@/lib/mobile/auth"
import { absoluteUrl, ar, courseModulesWithLessons, firstCodeBlock, isPublicCourse, ownsCourse, plainText } from "@/lib/mobile/data"
import { extractYouTubeVideoId } from "@/lib/video/youtube"

export const dynamic = "force-dynamic"

/** محتوى الدرس: للمالك فقط، أو إذا كان الدرس معاينة مجانية */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  const user = await getMobileUser(req)
  if (!user) return unauthorized()

  const lesson = await db.query.lessons.findFirst({ where: eq(lessons.id, id), with: { module: true } })
  if (!lesson) return notFound("الدرس")
  const courseId = lesson.courseId ?? lesson.module?.courseId
  const course = courseId ? await db.query.courses.findFirst({ where: eq(courses.id, courseId) }) : null
  if (!course) return notFound("الدورة")

  const owned = await ownsCourse(user, course)
  // المعاينة المجانية فقط لدروس دورة منشورة في الكتالوج
  if (!owned && !(lesson.isPreview && isPublicCourse(course))) {
    return apiError("not_entitled", "هذا الدرس متاح بعد شراء الدورة.", 403)
  }

  const mods = await courseModulesWithLessons(course.id)
  const all = mods.flatMap((m: any) => m.lessons.map((l: any) => ({ ...l, moduleId: m.id })))
  const idx = all.findIndex((l: any) => l.id === id)
  const mod = mods.find((m: any) => m.lessons.some((l: any) => l.id === id))
  const inModule = mod ? mod.lessons.findIndex((l: any) => l.id === id) + 1 : 1

  // آخر وصول (لـ «متابعة التعلّم» ونشاط الأسبوع)
  if (owned) {
    await db.update(enrollments).set({ lastAccessedAt: new Date() })
      .where(and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id)))
  }

  const raw = lesson.videoUrl || ""
  const yt = raw ? extractYouTubeVideoId(raw) : null
  const content = ar(lesson.contentAr, lesson.contentEn)
  const code = firstCodeBlock(content)
  const enrollment = owned
    ? await db.query.enrollments.findFirst({ where: and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id)) })
    : null

  return NextResponse.json({
    id: lesson.id,
    courseId: course.id,
    type: lesson.type,
    moduleTitle: mod ? ar(mod.titleAr, mod.titleEn) : "",
    indexInModule: inModule,
    moduleCount: mod ? mod.lessons.length : 1,
    indexInCourse: idx + 1,
    courseTotal: all.length,
    title: ar(lesson.titleAr, lesson.titleEn),
    body: plainText(content) || plainText(ar(lesson.descriptionAr, lesson.descriptionEn)),
    code: code?.code ?? null,
    codeLanguage: code?.language ?? null,
    videoUrl: yt ? `https://www.youtube.com/watch?v=${yt}` : absoluteUrl(raw) ?? "",
    videoKind: yt ? "youtube" : raw ? "file" : "none",
    durationSec: (lesson.durationMinutes ?? 0) * 60,
    prevLessonId: idx > 0 ? all[idx - 1].id : null,
    nextLessonId: idx >= 0 && idx < all.length - 1 ? all[idx + 1].id : null,
    quizId: lesson.type === "quiz" ? ((lesson.quizConfig as any)?.quizId ?? null) : null,
    discussionCount: 0,
    completed: ((enrollment?.completedLessons as string[] | null) ?? []).includes(lesson.id),
    attachments: ((lesson.attachments as any[]) ?? []).map((a) => ({ name: a.name, url: absoluteUrl(a.url) })),
  })
})
