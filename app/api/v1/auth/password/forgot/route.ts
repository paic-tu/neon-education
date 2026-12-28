import { z } from "zod"
import { clientIp, findUserByEmail, handler, normalizeEmail, rateLimited, tooManyRequests } from "@/lib/mobile/auth"
import { issueCode, sendCodeEmail } from "@/lib/mobile/codes"

export const dynamic = "force-dynamic"

const Body = z.object({ email: z.string().trim().email().max(255) })

/** يرسل رمز استعادة كلمة المرور. يرجع 204 دايمًا عشان ما يكشف إذا الإيميل مسجّل */
export const POST = handler(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return new Response(null, { status: 204 })
  const email = normalizeEmail(parsed.data.email)
  if (rateLimited(`forgot:ip:${clientIp(req)}`, 10, 60 * 60) || rateLimited(`forgot:${email}`, 3, 15 * 60)) {
    return tooManyRequests()
  }
  const user = await findUserByEmail(email)
  if (user && user.isActive) {
    try {
      await sendCodeEmail("reset", user.email, user.name, await issueCode("reset", user.email))
    } catch (e) {
      console.error("[mobile-api] reset email", e)
    }
  }
  return new Response(null, { status: 204 })
})
