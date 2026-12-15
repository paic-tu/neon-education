import { encode, decode } from "next-auth/jwt"
import { NextResponse } from "next/server"
import { createHash, randomBytes } from "node:crypto"
import { and, eq, gt, lt, sql } from "drizzle-orm"
import bcrypt from "bcryptjs"
import { db } from "@/lib/db"
import { sessions, users } from "@/lib/db/schema"

/**
 * مصادقة تطبيق الجوال (Bearer tokens) مع جلسات محفوظة على الخادم.
 * - نفس سر الموقع AUTH_SECRET، لكن بـ salt مختلف عشان توكن التطبيق ما ينفع ككوكي للموقع والعكس.
 * - كل تسجيل دخول = صف في جدول sessions (token = "mobile:" + sha256 لسر الـ refresh الحالي).
 * - access (ساعة) يحمل sid، ويُرفض فورًا إذا انحذفت الجلسة (تسجيل خروج).
 * - refresh (60 يوم) يُستخدم مرة واحدة: التجديد يبدّل السر ذرّيًا، وإعادة استخدام توكن قديم تلغي الجلسة كاملة.
 * - pv: بصمة كلمة المرور الحالية → تغيير كلمة المرور يلغي كل توكنات الجوال.
 */

export const ACCESS_TTL = 60 * 60
const REFRESH_TTL = 60 * 60 * 24 * 60
const ACCESS_SALT = "neon.mobile.access.v1"
const REFRESH_SALT = "neon.mobile.refresh.v1"
const SESSION_PREFIX = "mobile:"

function secret() {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!s) throw new Error("AUTH_SECRET is not configured")
  return s
}

export type MobileUserRow = typeof users.$inferSelect

const sha256 = (v: string) => createHash("sha256").update(v).digest("base64url")
const sessionKey = (rid: string) => `${SESSION_PREFIX}${sha256(rid)}`
const isUuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f-]{36}$/i.test(v)

/** بصمة قصيرة لكلمة المرور الحالية (لا تكشف الهاش نفسه) */
function passwordVersion(user: Pick<MobileUserRow, "passwordHash">) {
  return sha256(`${secret()}:${user.passwordHash ?? ""}`).slice(0, 16)
}

async function signPair(user: MobileUserRow, sid: string, rid: string) {
  const pv = passwordVersion(user)
  const [accessToken, refreshToken] = await Promise.all([
    encode({ token: { sub: user.id, typ: "access", sid, pv }, secret: secret(), salt: ACCESS_SALT, maxAge: ACCESS_TTL }),
    encode({ token: { sub: user.id, typ: "refresh", sid, rid, pv }, secret: secret(), salt: REFRESH_SALT, maxAge: REFRESH_TTL }),
  ])
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL }
}

/** جلسة جديدة (تسجيل دخول أو حساب جديد) */
export async function issueTokens(user: MobileUserRow) {
  // تنظيف الجلسات المنتهية لهذا المستخدم
  await db.delete(sessions).where(and(eq(sessions.userId, user.id), lt(sessions.expiresAt, new Date())))
  const rid = randomBytes(32).toString("base64url")
  const [row] = await db
    .insert(sessions)
    .values({ userId: user.id, token: sessionKey(rid), expiresAt: new Date(Date.now() + REFRESH_TTL * 1000) })
    .returning({ id: sessions.id })
  return signPair(user, row.id, rid)
}

async function decodeToken(token: string, salt: string, typ: string) {
  try {
    const payload = await decode({ token, secret: secret(), salt })
    if (!payload?.sub || payload.typ !== typ || !isUuid(payload.sid)) return null
    return payload as typeof payload & { sub: string; sid: string; rid?: string; pv?: string }
  } catch {
    return null
  }
}

async function activeUser(userId: string, pv: unknown) {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) })
  if (!user || !user.isActive || pv !== passwordVersion(user)) return null
  return user
}

/** المستخدم الحالي من الهيدر Authorization: Bearer <token>، أو null */
export async function getMobileUser(req: Request): Promise<MobileUserRow | null> {
  const header = req.headers.get("authorization") || ""
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match) return null
  const payload = await decodeToken(match[1].trim(), ACCESS_SALT, "access")
  if (!payload) return null
  const session = await db.query.sessions.findFirst({
    where: and(eq(sessions.id, payload.sid), eq(sessions.userId, payload.sub), gt(sessions.expiresAt, new Date())),
    columns: { id: true },
  })
  if (!session) return null
  return activeUser(payload.sub, payload.pv)
}

/**
 * تجديد ذرّي: يبدّل سر الجلسة فقط إذا التوكن المقدَّم هو الأحدث.
 * توكن مستهلك أو منسوخ قديم → تُلغى الجلسة كلها (كشف إعادة الاستخدام).
 */
export async function rotateRefreshToken(refreshToken: string) {
  const payload = await decodeToken(refreshToken, REFRESH_SALT, "refresh")
  if (!payload || typeof payload.rid !== "string") return null
  const user = await activeUser(payload.sub, payload.pv)
  if (!user) {
    await db.delete(sessions).where(and(eq(sessions.id, payload.sid), eq(sessions.userId, payload.sub)))
    return null
  }
  const nextRid = randomBytes(32).toString("base64url")
  const rotated = await db
    .update(sessions)
    .set({ token: sessionKey(nextRid), expiresAt: new Date(Date.now() + REFRESH_TTL * 1000) })
    .where(and(
      eq(sessions.id, payload.sid),
      eq(sessions.userId, user.id),
      eq(sessions.token, sessionKey(payload.rid)),
      gt(sessions.expiresAt, new Date()),
    ))
    .returning({ id: sessions.id })
  if (!rotated.length) {
    await db.delete(sessions).where(and(eq(sessions.id, payload.sid), eq(sessions.userId, user.id)))
    return null
  }
  return { user, tokens: await signPair(user, payload.sid, nextRid) }
}

/** يحذف كل جلسات الجوال لمستخدم (بعد تغيير كلمة المرور مثلًا) */
export async function revokeAllSessions(userId: string) {
  await db.delete(sessions).where(eq(sessions.userId, userId))
}

/** تسجيل الخروج: يحذف جلسة هذا الجهاز (توكن الوصول أو الـ refresh كافي لتحديدها) */
export async function revokeSession(token: { access?: string | null; refresh?: string | null }) {
  const payload =
    (token.access ? await decodeToken(token.access, ACCESS_SALT, "access") : null) ??
    (token.refresh ? await decodeToken(token.refresh, REFRESH_SALT, "refresh") : null)
  if (!payload) return false
  await db.delete(sessions).where(and(eq(sessions.id, payload.sid), eq(sessions.userId, payload.sub)))
  return true
}

// MARK: - البحث عن المستخدم بالإيميل (مطابقة تامة، بدون wildcards)

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase()
}

/** مطابقة تامة غير حساسة لحالة الأحرف. لا نستخدم ilike لأن % و _ تصير wildcards */
export async function findUserByEmail(email: string) {
  return db.query.users.findFirst({ where: eq(sql`lower(${users.email})`, normalizeEmail(email)) })
}

// هاش ثابت نقارن معه لما المستخدم غير موجود، عشان زمن الرد ما يكشف وجود الحساب
const DUMMY_HASH = bcrypt.hashSync("neon-mobile-timing-equalizer", 10)

export async function verifyPassword(user: MobileUserRow | undefined | null, password: string) {
  const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH)
  return Boolean(user && user.isActive && user.passwordHash && ok)
}

// MARK: - تحديد المعدّل (best-effort داخل نفس النسخة؛ الحماية الأساسية من قاعدة Vercel Firewall)

const buckets = new Map<string, { count: number; resetAt: number }>()

/** على Vercel هذي الهيدرات يضبطها الخادم نفسه (ما يقدر العميل يزوّرها) */
export function clientIp(req: Request) {
  const first = (v: string | null) => (v || "").split(",")[0]?.trim() || ""
  return first(req.headers.get("x-vercel-forwarded-for")) || first(req.headers.get("x-real-ip")) || first(req.headers.get("x-forwarded-for")) || "unknown"
}

/** يرجع true إذا تجاوز الحد */
export function rateLimited(key: string, limit: number, windowSec: number) {
  const now = Date.now()
  if (buckets.size > 5000) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
  }
  const b = buckets.get(key)
  if (!b || b.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowSec * 1000 })
    return false
  }
  b.count += 1
  return b.count > limit
}

export const tooManyRequests = () =>
  apiError("rate_limited", "محاولات كثيرة. انتظر قليلًا وحاول مرة ثانية.", 429)

// MARK: - ردود موحّدة (نفس شكل Error في api/openapi.yaml)

export type ApiErrorCode =
  | "invalid_credentials" | "email_taken" | "unauthorized" | "not_found" | "not_entitled"
  | "already_owned" | "validation_failed" | "rate_limited" | "server_error" | "phone_taken" | "invalid_code"

export function apiError(code: ApiErrorCode, message: string, status: number, fields?: Record<string, string>) {
  return NextResponse.json({ code, message, ...(fields ? { fields } : {}) }, { status })
}

export const unauthorized = () => apiError("unauthorized", "انتهت الجلسة، سجّل دخولك من جديد.", 401)
export const notFound = (what = "المحتوى") => apiError("not_found", `${what} غير موجود.`, 404)
export const serverError = () => apiError("server_error", "حدث خطأ غير متوقع. حاول مرة ثانية.", 500)

/** يغلّف أي معالج: يحوّل الأخطاء غير المتوقعة لرد 500 موحّد بدل صفحة خطأ */
export function handler<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A) => {
    try {
      return await fn(...args)
    } catch (error) {
      console.error("[mobile-api]", error)
      return serverError()
    }
  }
}
