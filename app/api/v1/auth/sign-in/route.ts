import { NextResponse } from "next/server"
import { ilike } from "drizzle-orm"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import { apiError, handler, issueTokens } from "@/lib/mobile/auth"
import { toMe, userStats } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({ email: z.string().email(), password: z.string().min(1) })

export const POST = handler(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError("validation_failed", "تأكد من الإيميل وكلمة المرور.", 422)

  const user = await db.query.users.findFirst({ where: ilike(users.email, parsed.data.email.trim()) })
  const ok = user && user.isActive && user.passwordHash && (await bcrypt.compare(parsed.data.password, user.passwordHash))
  if (!ok) return apiError("invalid_credentials", "الإيميل أو كلمة المرور غير صحيحة.", 401)

  const tokens = await issueTokens(user.id)
  const me = toMe(user, await userStats(user))
  return NextResponse.json({ ...tokens, isNewUser: !me.onboarded, user: me })
})
