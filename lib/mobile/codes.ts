import { createHash, randomInt } from "node:crypto"
import { and, eq, gt, like } from "drizzle-orm"
import { db } from "@/lib/db"
import { passwordResetTokens } from "@/lib/db/schema"
import { sendMail } from "@/lib/mail"
import { getSiteSettings } from "@/lib/db/queries"
import { renderVerificationCodeEmail } from "@/lib/emails"

/**
 * رموز من ٦ أرقام للتطبيق (تأكيد الإيميل، استعادة كلمة المرور).
 * نخزّنها في جدول password_reset_tokens الموجود بدون جدول جديد:
 * token = "m<purpose>:" + sha256(سر + الغرض + الإيميل + الرمز) — الرمز نفسه ما ينحفظ.
 * كل رمز يُستخدم مرة وحدة، وبعد ٥ محاولات غلط ينحذف.
 */
export type CodePurpose = "verify" | "reset"

const TTL_MIN: Record<CodePurpose, number> = { verify: 30, reset: 15 }
const MAX_FAILS = 5
const fails = new Map<string, number>()

function secret() {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!s) throw new Error("AUTH_SECRET is not configured")
  return s
}

const prefix = (p: CodePurpose) => `m${p}:`
const tokenFor = (p: CodePurpose, email: string, code: string) =>
  prefix(p) + createHash("sha256").update(`${secret()}:${p}:${email}:${code}`).digest("hex")

async function clear(p: CodePurpose, email: string) {
  await db.delete(passwordResetTokens).where(and(eq(passwordResetTokens.email, email), like(passwordResetTokens.token, `${prefix(p)}%`)))
}

export async function issueCode(p: CodePurpose, email: string) {
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0")
  await clear(p, email)
  await db.insert(passwordResetTokens).values({
    email,
    token: tokenFor(p, email, code),
    expiresAt: new Date(Date.now() + TTL_MIN[p] * 60_000),
  })
  fails.delete(`${p}:${email}`)
  return code
}

/** يرجع true لو الرمز صحيح وما انتهى، ويحذفه (استخدام واحد) */
export async function consumeCode(p: CodePurpose, email: string, code: string) {
  const clean = code.replace(/\D/g, "")
  if (clean.length !== 6) return false
  const used = await db
    .delete(passwordResetTokens)
    .where(and(
      eq(passwordResetTokens.email, email),
      eq(passwordResetTokens.token, tokenFor(p, email, clean)),
      gt(passwordResetTokens.expiresAt, new Date()),
    ))
    .returning({ id: passwordResetTokens.id })
  if (used.length) {
    fails.delete(`${p}:${email}`)
    return true
  }
  const key = `${p}:${email}`
  const n = (fails.get(key) ?? 0) + 1
  fails.set(key, n)
  if (n >= MAX_FAILS) {
    fails.delete(key)
    await clear(p, email)
  }
  return false
}

export async function sendCodeEmail(p: CodePurpose, email: string, name: string | null | undefined, code: string) {
  const settings = await getSiteSettings()
  const { html, text } = await renderVerificationCodeEmail({
    language: "ar",
    verificationCode: code,
    userName: name ?? undefined,
    expirationMinutes: TTL_MIN[p],
  })
  await sendMail({
    to: email,
    subject: p === "verify"
      ? `رمز تأكيد إيميلك - ${settings.siteName}`
      : `رمز استعادة كلمة المرور - ${settings.siteName}`,
    html,
    text,
  })
}
