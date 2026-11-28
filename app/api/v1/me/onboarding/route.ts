import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, unauthorized } from "@/lib/mobile/auth"

export const dynamic = "force-dynamic"

const Body = z.object({
  goal: z.enum(["new_job", "current_job", "promotion", "explore"]),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  interests: z.array(z.string()).optional(),
  weeklyDays: z.number().int().min(1).max(7),
})

/** يحفظ إجابات أول تجربة داخل users.preferences.mobile.onboarding */
export const PUT = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError("validation_failed", "تأكد من الإجابات.", 422)

  const prefs = (user.preferences as any) || {}
  await db
    .update(users)
    .set({
      preferences: { ...prefs, mobile: { ...(prefs.mobile || {}), onboarding: { ...parsed.data, at: new Date().toISOString() } } },
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
  return new Response(null, { status: 204 })
})
