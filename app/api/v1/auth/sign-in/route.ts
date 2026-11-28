import { NextResponse } from "next/server"
import { z } from "zod"
import {
  apiError, clientIp, findUserByEmail, handler, issueTokens, normalizeEmail, rateLimited, tooManyRequests, verifyPassword,
} from "@/lib/mobile/auth"
import { toMe, userStats } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({ email: z.string().trim().email().max(255), password: z.string().min(1).max(128) })

export const POST = handler(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return apiError("validation_failed", "تأكد من الإيميل وكلمة المرور.", 422)
  const email = normalizeEmail(parsed.data.email)

  // حد المحاولات: لكل IP ولكل إيميل
  if (rateLimited(`signin:ip:${clientIp(req)}`, 20, 15 * 60) || rateLimited(`signin:email:${email}`, 8, 15 * 60)) {
    return tooManyRequests()
  }

  const user = await findUserByEmail(email)
  if (!(await verifyPassword(user, parsed.data.password)) || !user) {
    return apiError("invalid_credentials", "الإيميل أو كلمة المرور غير صحيحة.", 401)
  }

  const tokens = await issueTokens(user)
  const me = toMe(user, await userStats(user))
  return NextResponse.json({ ...tokens, isNewUser: !me.onboarded, user: me })
})
