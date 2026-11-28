import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { apiError, getMobileUser, handler, unauthorized } from "@/lib/mobile/auth"
import { toMe, userStats } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

export const GET = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  return NextResponse.json(toMe(user, await userStats(user)))
})

const Patch = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  preferences: z
    .object({
      appearance: z.enum(["system", "light", "dark"]).optional(),
      addressForm: z.enum(["neutral", "masculine", "feminine"]).optional(),
      downloadsWifiOnly: z.boolean().optional(),
    })
    .optional(),
})

export const PATCH = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const parsed = Patch.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError("validation_failed", "تأكد من البيانات المدخلة.", 422)

  const prefs = (user.preferences as any) || {}
  const mobile = { ...(prefs.mobile || {}), ...(parsed.data.preferences || {}) }
  const [updated] = await db
    .update(users)
    .set({
      ...(parsed.data.name ? { name: parsed.data.name } : {}),
      preferences: { ...prefs, mobile },
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .returning()
  return NextResponse.json(toMe(updated, await userStats(updated)))
})
