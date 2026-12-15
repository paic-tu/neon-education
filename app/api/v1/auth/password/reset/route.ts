import bcrypt from "bcryptjs"
import { eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import {
  apiError, clientIp, findUserByEmail, handler, normalizeEmail, rateLimited, revokeAllSessions, tooManyRequests,
} from "@/lib/mobile/auth"
import { consumeCode } from "@/lib/mobile/codes"

export const dynamic = "force-dynamic"

const Body = z.object({
  email: z.string().trim().email().max(255),
  code: z.string().trim().min(4).max(12),
  password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل").max(128),
})

/** يغيّر كلمة المرور بالرمز، ويسجّل خروج كل أجهزة الجوال */
export const POST = handler(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) fields[String(issue.path[0])] = issue.message
    return apiError("validation_failed", "تأكد من البيانات المدخلة.", 422, fields)
  }
  const email = normalizeEmail(parsed.data.email)
  if (rateLimited(`reset:ip:${clientIp(req)}`, 20, 60 * 60) || rateLimited(`reset:${email}`, 8, 15 * 60)) {
    return tooManyRequests()
  }
  const user = await findUserByEmail(email)
  if (!user || !(await consumeCode("reset", user.email, parsed.data.code))) {
    return apiError("invalid_code", "الرمز غير صحيح أو انتهى. اطلب رمز جديد.", 422, { code: "الرمز غير صحيح" })
  }
  await db.update(users)
    .set({ passwordHash: await bcrypt.hash(parsed.data.password, 10), updatedAt: new Date() })
    .where(eq(users.id, user.id))
  await revokeAllSessions(user.id)
  return new Response(null, { status: 204 })
})
