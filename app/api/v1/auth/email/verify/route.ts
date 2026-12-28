import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, rateLimited, tooManyRequests, unauthorized } from "@/lib/mobile/auth"
import { consumeCode } from "@/lib/mobile/codes"
import { toMe, userStats } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({ code: z.string().trim().min(4).max(12) })

/** يتحقق من رمز الإيميل ويحفظ إنه متأكَّد (users.preferences.mobile.emailVerifiedAt) */
export const POST = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  if (rateLimited(`verify-try:${user.id}`, 8, 15 * 60)) return tooManyRequests()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success || !(await consumeCode("verify", user.email, parsed.data.code))) {
    return apiError("invalid_code", "الرمز غير صحيح أو انتهى. اطلب رمز جديد.", 422, { code: "الرمز غير صحيح" })
  }
  const prefs = (user.preferences as any) || {}
  const next = { ...prefs, mobile: { ...(prefs.mobile || {}), emailVerifiedAt: new Date().toISOString() } }
  const [updated] = await db.update(users).set({ preferences: next, updatedAt: new Date() }).where(eq(users.id, user.id)).returning()
  return NextResponse.json(toMe(updated, await userStats(updated)))
})
