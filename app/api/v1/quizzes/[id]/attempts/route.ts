import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { challengeSubmissions, challenges } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, notFound, rateLimited, tooManyRequests, unauthorized } from "@/lib/mobile/auth"
import { canAccessQuiz } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({
  durationSec: z.number().int().min(0).optional(),
  answers: z.array(z.object({ questionId: z.string().max(10), optionIds: z.array(z.string().max(10)).min(1).max(20) })).max(200),
})

const norm = (v: unknown) => String(v ?? "").trim()

/** تصحيح المحاولة بنفس منطق submitQuizAction في الموقع، وحفظها في challenge_submissions */
export const POST = handler(async (req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const { id } = await ctx.params
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError("validation_failed", "الإجابات غير مكتملة.", 422)

  const quiz = await db.query.challenges.findFirst({ where: eq(challenges.id, id) })
  if (!quiz || !quiz.isActive) return notFound("الاختبار")
  if (!(await canAccessQuiz(user, quiz))) return apiError("not_entitled", "هذا الاختبار متاح بعد التسجيل في الدورة.", 403)
  if (rateLimited(`quiz:${user.id}:${quiz.id}`, 10, 60 * 60)) return tooManyRequests()
  const questions = Array.isArray(quiz.testCases) ? (quiz.testCases as any[]) : []
  if (!questions.length) return apiError("validation_failed", "الاختبار فاضي.", 422)

  const byId = new Map(parsed.data.answers.map((a) => [a.questionId, a.optionIds[0]]))
  const review = questions.map((q, i) => {
    const options: string[] = Array.isArray(q.options) ? q.options.map(String) : []
    const chosenIdx = Number(byId.get(String(i)))
    const chosen = Number.isInteger(chosenIdx) ? options[chosenIdx] : undefined
    let correctIdx = options.findIndex((o) => norm(o) === norm(q.answer))
    if (correctIdx === -1) {
      const n = Number.parseInt(norm(q.answer), 10)
      if (!Number.isNaN(n) && n >= 0 && n < options.length) correctIdx = n
    }
    const correct = chosen !== undefined && correctIdx >= 0 && chosenIdx === correctIdx
    return {
      questionId: String(i),
      correct,
      correctOptionIds: correctIdx >= 0 ? [String(correctIdx)] : [],
      chosen: chosen ?? null,
      explanation: correctIdx >= 0 ? `الإجابة الصحيحة: ${options[correctIdx]}` : "",
    }
  })

  const correctCount = review.filter((r) => r.correct).length
  const score = Math.round((correctCount / questions.length) * 100)
  const passed = score >= 70

  await db.insert(challengeSubmissions).values({
    userId: user.id,
    challengeId: quiz.id,
    result: review.map((r, i) => ({ questionIndex: i, isCorrect: r.correct, userAnswer: r.chosen, correctAnswer: questions[i]?.answer })),
    score,
    isPassed: passed,
  })

  return NextResponse.json({
    correct: correctCount,
    total: questions.length,
    score: score / 100,
    passed,
    durationSec: parsed.data.durationSec ?? 0,
    unlockedModuleId: null,
    certificateId: null,
    review,
  })
})
