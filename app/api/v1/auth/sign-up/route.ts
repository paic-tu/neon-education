import { NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { z } from "zod"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"
import {
  apiError, clientIp, findUserByEmail, handler, issueTokens, normalizeEmail, rateLimited, tooManyRequests,
} from "@/lib/mobile/auth"
import { toMe } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({
  name: z.string().trim().min(2, "اكتب اسمك").max(80),
  email: z.string().trim().email("الإيميل غير صحيح").max(255),
  password: z.string().min(8, "كلمة المرور 8 أحرف على الأقل").max(128),
  phoneNumber: z.string().trim().min(8, "رقم الجوال غير صحيح").max(20),
})

export const POST = handler(async (req: Request) => {
  if (rateLimited(`signup:ip:${clientIp(req)}`, 5, 60 * 60)) return tooManyRequests()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) {
    const fields: Record<string, string> = {}
    for (const issue of parsed.error.issues) fields[String(issue.path[0])] = issue.message
    return apiError("validation_failed", "تأكد من البيانات المدخلة.", 422, fields)
  }
  const { name, password, phoneNumber } = parsed.data
  const email = normalizeEmail(parsed.data.email)

  const existing = await findUserByEmail(email)
  if (existing) return apiError("email_taken", "الإيميل مسجّل مسبقًا. سجّل دخولك بدلًا من ذلك.", 409, { email: "الإيميل مسجّل مسبقًا" })

  const [user] = await db
    .insert(users)
    .values({
      name,
      email,
      phoneNumber,
      passwordHash: await bcrypt.hash(password, 10),
      role: "student",
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning()

  const tokens = await issueTokens(user)
  return NextResponse.json({ ...tokens, isNewUser: true, user: toMe(user) }, { status: 201 })
})
