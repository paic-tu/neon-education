import { NextResponse } from "next/server"
import { z } from "zod"
import {
  apiError, clientIp, findUserByEmail, handler, issueTokens, normalizeEmail, rateLimited, tooManyRequests, verifyPassword,
} from "@/lib/mobile/auth"
import { toMe, userStats } from "@/lib/mobile/data"
import { findUsersByPhone, toE164 } from "@/lib/mobile/phone"

export const dynamic = "force-dynamic"

// identifier: إيميل أو جوال بصيغة دولية. email محفوظ للتوافق مع النسخ القديمة من التطبيق.
const Body = z.object({
  identifier: z.string().trim().min(3).max(255).optional(),
  email: z.string().trim().max(255).optional(),
  password: z.string().min(1).max(128),
})

export const POST = handler(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  const id = parsed.success ? (parsed.data.identifier ?? parsed.data.email ?? "") : ""
  if (!parsed.success || !id) return apiError("validation_failed", "اكتب إيميلك أو جوالك وكلمة المرور.", 422)

  const isEmail = id.includes("@")
  const key = isEmail ? normalizeEmail(id) : (toE164(id) ?? id)
  if (rateLimited(`signin:ip:${clientIp(req)}`, 20, 15 * 60) || rateLimited(`signin:id:${key}`, 8, 15 * 60)) {
    return tooManyRequests()
  }

  let user: Awaited<ReturnType<typeof findUserByEmail>> | null = null
  if (isEmail) {
    user = (await findUserByEmail(key)) ?? null
  } else if (toE164(id)) {
    const found = await findUsersByPhone(key)
    user = found.length === 1 ? found[0] : null   // رقم مكرر عند أكثر من حساب: لازم الإيميل
  }

  if (!(await verifyPassword(user, parsed.data.password)) || !user) {
    return apiError("invalid_credentials", isEmail ? "الإيميل أو كلمة المرور غير صحيحة." : "رقم الجوال أو كلمة المرور غير صحيحة.", 401)
  }

  const tokens = await issueTokens(user)
  const me = toMe(user, await userStats(user))
  return NextResponse.json({ ...tokens, isNewUser: !me.onboarded, user: me })
})
