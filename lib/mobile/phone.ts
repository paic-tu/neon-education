import { sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"

/** يحوّل الأرقام العربية والفارسية لأرقام لاتينية */
export function latinDigits(s: string) {
  return s
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0))
}

/** رقم دولي بصيغة E.164 (+9665XXXXXXXX) أو null */
export function toE164(raw: string) {
  const s = latinDigits(raw).replace(/[^\d+]/g, "")
  const v = s.startsWith("00") ? "+" + s.slice(2) : s
  return /^\+[1-9]\d{6,14}$/.test(v) ? v : null
}

/** المستخدمين بهالرقم (نقارن الأرقام فقط عشان الرموز والمسافات ما تفرق) */
export async function findUsersByPhone(e164: string) {
  const digits = e164.slice(1)
  return db.query.users.findMany({
    where: sql`regexp_replace(coalesce(${users.phoneNumber}, ''), '[^0-9]', '', 'g') = ${digits}`,
    limit: 2,
  })
}
