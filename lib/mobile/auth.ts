import { encode, decode } from "next-auth/jwt"
import { NextResponse } from "next/server"
import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { users } from "@/lib/db/schema"

/**
 * مصادقة تطبيق الجوال (Bearer tokens).
 * نفس سر الموقع AUTH_SECRET، لكن بـ salt مختلف عشان توكن التطبيق ما ينفع ككوكي للموقع والعكس.
 * - access: ساعة واحدة
 * - refresh: 60 يوم، ويتجدد مع كل استخدام
 */

export const ACCESS_TTL = 60 * 60
const REFRESH_TTL = 60 * 60 * 24 * 60
const ACCESS_SALT = "neon.mobile.access.v1"
const REFRESH_SALT = "neon.mobile.refresh.v1"

function secret() {
  const s = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET
  if (!s) throw new Error("AUTH_SECRET is not configured")
  return s
}

export type MobileUserRow = typeof users.$inferSelect

export async function issueTokens(userId: string) {
  const [accessToken, refreshToken] = await Promise.all([
    encode({ token: { sub: userId, typ: "access" }, secret: secret(), salt: ACCESS_SALT, maxAge: ACCESS_TTL }),
    encode({ token: { sub: userId, typ: "refresh" }, secret: secret(), salt: REFRESH_SALT, maxAge: REFRESH_TTL }),
  ])
  return { accessToken, refreshToken, expiresIn: ACCESS_TTL }
}

async function userFromToken(token: string, salt: string, typ: string): Promise<MobileUserRow | null> {
  try {
    const payload = await decode({ token, secret: secret(), salt })
    if (!payload?.sub || payload.typ !== typ) return null
    const user = await db.query.users.findFirst({ where: eq(users.id, String(payload.sub)) })
    if (!user || !user.isActive) return null
    return user
  } catch {
    return null
  }
}

export function userFromRefreshToken(token: string) {
  return userFromToken(token, REFRESH_SALT, "refresh")
}

/** المستخدم الحالي من الهيدر Authorization: Bearer <token>، أو null */
export async function getMobileUser(req: Request): Promise<MobileUserRow | null> {
  const header = req.headers.get("authorization") || ""
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match) return null
  return userFromToken(match[1].trim(), ACCESS_SALT, "access")
}

// MARK: - ردود موحّدة (نفس شكل Error في api/openapi.yaml)

export type ApiErrorCode =
  | "invalid_credentials" | "email_taken" | "unauthorized" | "not_found" | "not_entitled"
  | "already_owned" | "validation_failed" | "rate_limited" | "server_error"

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
