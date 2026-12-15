import { getMobileUser, handler, rateLimited, tooManyRequests, unauthorized } from "@/lib/mobile/auth"
import { issueCode, sendCodeEmail } from "@/lib/mobile/codes"

export const dynamic = "force-dynamic"

/** يرسل رمز تأكيد جديد لإيميل المستخدم الحالي */
export const POST = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  if (rateLimited(`verify-send:${user.id}`, 3, 10 * 60)) return tooManyRequests()
  await sendCodeEmail("verify", user.email, user.name, await issueCode("verify", user.email))
  return new Response(null, { status: 204 })
})
