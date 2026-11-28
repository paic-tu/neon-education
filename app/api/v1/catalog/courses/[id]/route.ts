import { NextResponse } from "next/server"
import { and, count, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { courses, enrollments } from "@/lib/db/schema"
import { getMobileUser, handler, notFound } from "@/lib/mobile/auth"
import { ar, courseModulesWithLessons, courseReviews, ownsCourse, toCourseSummary, toLessonSummary } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const levelText: Record<string, string> = { beginner: "مبتدئ", intermediate: "متوسط", advanced: "متقدم" }

/** صفحة الدورة: بدون محتوى الدروس (المحتوى من /learning/lessons/{id} بعد التحقق من الملكية) */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  const course = await db.query.courses.findFirst({
    where: and(eq(courses.id, id), eq(courses.isPublished, true), eq(courses.isApproved, true), eq(courses.deletionRequested, false)),
    with: { instructor: true, category: true },
  })
  if (!course) return notFound("الدورة")

  const user = await getMobileUser(req)
  const owned = user ? await ownsCourse(user, course) : false
  const enrollment = user
    ? await db.query.enrollments.findFirst({ where: and(eq(enrollments.userId, user.id), eq(enrollments.courseId, id)) })
    : null
  const done = new Set<string>((owned && enrollment?.completedLessons) || [])

  const mods = await courseModulesWithLessons(id)
  const lessonsTotal = mods.reduce((n: number, m: any) => n + m.lessons.length, 0)
  const quizzes = mods.reduce((n: number, m: any) => n + m.lessons.filter((l: any) => l.type === "quiz").length, 0)
  const { breakdown, reviews } = await courseReviews(id)

  const instructorCourses = await db.select({ c: count() }).from(courses)
    .where(and(eq(courses.instructorId, course.instructorId), eq(courses.isPublished, true)))
  const instructorLearners = await db.select({ c: count() }).from(enrollments)
    .innerJoin(courses, eq(enrollments.courseId, courses.id))
    .where(eq(courses.instructorId, course.instructorId))

  const summary = toCourseSummary(course, { lessonsCount: lessonsTotal, owned, progress: owned ? (enrollment?.progress ?? 0) / 100 : null })
  const hours = course.duration ? Math.max(1, Math.round(course.duration / 60)) : null

  return NextResponse.json({
    course: summary,
    breadcrumb: [course.category ? ar(course.category.nameAr, course.category.nameEn) : "دورات"],
    provider: course.instructor?.name ?? "نيون",
    learners: `${course.enrollmentCount ?? 0} متعلّم`,
    previewDuration: "",
    previewVideoUrl: course.previewVideoUrl || null,
    description: ar(course.descriptionAr, course.descriptionEn),
    facts: [
      { icon: "rosette", title: "شهادة من نيون", subtitle: "عند إكمال كل الدروس" },
      { icon: "chart.bar", title: `مستوى ${levelText[course.difficulty] ?? ""}`, subtitle: course.difficulty === "beginner" ? "لا يتطلب أي خبرة سابقة" : "يفضّل معرفة الأساسيات" },
      ...(hours ? [{ icon: "clock", title: `${hours} ساعة تقريبًا`, subtitle: "تعلّم بالسرعة اللي تناسبك" }] : []),
      { icon: "book", title: `${lessonsTotal} درسًا${quizzes ? ` و${quizzes} اختبارات` : ""}`, subtitle: course.language === "en" ? "باللغة الإنجليزية" : "بالعربي" },
    ],
    modules: mods.map((m: any) => ({
      id: m.id,
      title: ar(m.titleAr, m.titleEn),
      lessons: m.lessons.map((l: any) => toLessonSummary(l, done)),
      quizId: null,
    })),
    outcomes: (course.learningOutcomes as string[] | null) ?? [],
    skills: (course.tags as string[] | null) ?? [],
    instructor: {
      name: course.instructor?.name ?? "",
      title: course.instructor?.headline ?? "",
      bio: course.instructor?.bio ?? "",
      photoUrl: course.instructor?.avatarUrl ?? null,
      courses: Number(instructorCourses[0]?.c ?? 0),
      learners: String(instructorLearners[0]?.c ?? 0),
      rating: course.rating ? Number(course.rating) : 0,
    },
    ratingBreakdown: breakdown,
    reviews,
  })
})
