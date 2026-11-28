import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { challenges } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, notFound, unauthorized } from "@/lib/mobile/auth"
import { ar, canAccessQuiz } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

/** أسئلة الاختبار بدون الإجابات الصحيحة (التصحيح على الخادم) */
export const GET = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const quiz = await db.query.challenges.findFirst({ where: eq(challenges.id, id) })
  if (!quiz || !quiz.isActive) return notFound("الاختبار")
  if (!(await canAccessQuiz(user, quiz))) return apiError("not_entitled", "هذا الاختبار متاح بعد التسجيل في الدورة.", 403)

  const questions = Array.isArray(quiz.testCases) ? (quiz.testCases as any[]) : []
  return NextResponse.json({
    id: quiz.id,
    courseId: quiz.courseId,
    title: ar(quiz.titleAr, quiz.titleEn),
    passThreshold: 0.7,
    attemptsLeft: null,
    questions: questions.map((q, i) => ({
      id: String(i),
      prompt: String(q.question ?? ""),
      kind: "single",
      options: (Array.isArray(q.options) ? q.options : []).map((o: any, j: number) => ({ id: String(j), text: String(o) })),
    })),
  })
})
