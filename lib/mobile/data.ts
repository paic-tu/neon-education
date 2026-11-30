import { and, asc, count, desc, eq, inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  categories, certificates, courses, enrollments, lessons, modules, orderItems, orders, reviews, users,
} from "@/lib/db/schema"
import type { MobileUserRow } from "@/lib/mobile/auth"

/**
 * تحويل بيانات الموقع إلى شكل عقد تطبيق الجوال (api/openapi.yaml).
 * كل النصوص بالعربي أولًا، وترجع للإنجليزي إذا العربي فاضي.
 */

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://neonedu.org")
  .replace(/\/+$/, "")
  .replace(/^http:\/\/(?!localhost|127\.0\.0\.1)/i, "https://")

export const ar = (a?: string | null, e?: string | null) => (a && a.trim()) || (e && e.trim()) || ""

export function absoluteUrl(url?: string | null) {
  if (!url) return null
  // التطبيق ما يقبل http (App Transport Security)، فنرجّع الروابط دايمًا https
  if (/^http:\/\//i.test(url)) return url.replace(/^http:\/\//i, "https://")
  if (/^https:\/\//i.test(url)) return url
  if (url.startsWith("/")) return `${APP_URL}${url}`
  return url
}

/** الدورات المدفوعة اللي اعتمدت Apple منتج الشراء الداخلي لها (قائمة IDs مفصولة بفواصل) */
function iapEnabled(courseId: string) {
  const list = (process.env.MOBILE_IAP_COURSE_IDS || "").split(",").map((s) => s.trim()).filter(Boolean)
  return list.includes(courseId)
}

export function appleProductId(courseId: string) {
  return `neon.course.${courseId.replace(/-/g, "_")}`
}

type CoverStyle = "programming" | "data" | "ai" | "security" | "design"

function coverStyleFor(text: string): CoverStyle {
  const t = text.toLowerCase()
  if (/(data|sql|بيانات|تحليل|excel|power ?bi)/i.test(t)) return "data"
  if (/(ai|ذكاء|machine|تعلم الآلة|تعلّم الآلة|llm|gpt)/i.test(t)) return "ai"
  if (/(security|cyber|أمن|سيبراني|اختراق)/i.test(t)) return "security"
  if (/(design|ux|ui|تصميم|figma)/i.test(t)) return "design"
  return "programming"
}

function coverSymbolFor(text: string): string {
  const checks: Array<[RegExp, string]> = [
    [/python|بايثون/i, "Py"], [/sql/i, "SQL"], [/\bux\b|تجربة المستخدم/i, "UX"], [/\bai\b|ذكاء/i, "AI"],
    [/javascript|جافاسكربت/i, "JS"], [/react/i, "React"], [/html|css|ويب/i, "</>"], [/أمن|سيبراني|security/i, "{ }"],
    [/data|بيانات/i, "Data"],
  ]
  for (const [re, sym] of checks) if (re.test(text)) return sym
  return "</>"
}

export function priceOf(course: { id: string; price: unknown; isFree: boolean }) {
  const amount = Number.parseFloat(String(course.price ?? "0"))
  const isFree = course.isFree || !Number.isFinite(amount) || amount <= 0
  return {
    isFree,
    amount: isFree ? null : amount,
    currency: isFree ? null : "SAR",
    appleProductId: isFree ? null : appleProductId(course.id),
    googleProductId: null,
  }
}

type CourseRow = typeof courses.$inferSelect & {
  category?: { nameAr: string; nameEn: string; slug: string } | null
  instructor?: { name: string } | null
}

export function toCourseSummary(c: CourseRow, extra: { lessonsCount?: number; owned?: boolean; progress?: number | null } = {}) {
  const title = ar(c.titleAr, c.titleEn)
  const categoryText = `${c.category?.slug ?? ""} ${c.category?.nameEn ?? ""} ${c.category?.nameAr ?? ""} ${title} ${c.titleEn}`
  const price = priceOf(c)
  return {
    id: c.id,
    slug: c.slug,
    title,
    trackName: c.category ? ar(c.category.nameAr, c.category.nameEn) : null,
    coverStyle: coverStyleFor(categoryText),
    coverSymbol: coverSymbolFor(`${c.titleEn} ${title}`),
    thumbnailUrl: absoluteUrl(c.thumbnailUrl),
    level: c.difficulty,
    durationHours: c.duration ? Math.max(1, Math.round(c.duration / 60)) : null,
    lessonsCount: extra.lessonsCount ?? null,
    rating: c.rating ? Number(c.rating) : null,
    ratingsCount: c.reviewsCount ?? 0,
    price,
    owned: extra.owned ?? false,
    progress: extra.progress ?? null,
    appStatus: price.isFree || iapEnabled(c.id) ? "available" : "coming_soon",
  }
}

/** عدد الدروس لكل دورة (استعلام واحد) */
export async function lessonCounts(courseIds: string[]) {
  if (!courseIds.length) return new Map<string, number>()
  const rows: Array<{ courseId: string; c: number }> = await db
    .select({ courseId: lessons.courseId, c: count() })
    .from(lessons)
    .where(inArray(lessons.courseId, courseIds))
    .groupBy(lessons.courseId)
  return new Map(rows.map((r) => [r.courseId, Number(r.c)]))
}

/** الدورات المنشورة والمعتمدة فقط (نفس كتالوج الموقع) */
export async function publishedCourses(): Promise<CourseRow[]> {
  return db.query.courses.findMany({
    where: and(eq(courses.isPublished, true), eq(courses.isApproved, true), eq(courses.deletionRequested, false)),
    with: { instructor: { columns: { name: true } }, category: true },
    orderBy: [desc(courses.createdAt)],
  })
}

async function hasPaidOrder(userId: string, courseId: string) {
  const rows = await db
    .select({ c: count() })
    .from(orderItems)
    .innerJoin(orders, eq(orderItems.orderId, orders.id))
    .where(and(eq(orders.userId, userId), inArray(orders.status, ["paid", "shipped", "delivered"]), eq(orderItems.courseId, courseId)))
  return Number(rows[0]?.c ?? 0) > 0
}

/** نفس قاعدة الموقع: تسجيل نشط، والدورة المدفوعة تحتاج طلب مدفوع */
export async function ownsCourse(user: MobileUserRow, course: { id: string; isFree: boolean; price: unknown; instructorId?: string }) {
  if (user.role === "admin" || course.instructorId === user.id) return true
  const enrollment = await db.query.enrollments.findFirst({
    where: and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id)),
  })
  if (!enrollment || enrollment.status !== "active") return false
  if (priceOf(course).isFree) return true
  return hasPaidOrder(user.id, course.id)
}

/** دورة متاحة للعامة في الكتالوج (منشورة ومعتمدة وغير مطلوب حذفها) */
export function isPublicCourse(course: { isPublished: boolean; isApproved: boolean; deletionRequested?: boolean | null }) {
  return course.isPublished && course.isApproved && !course.deletionRequested
}

/**
 * صلاحية الوصول لاختبار: إذا الاختبار مربوط بدورة لازم يملكها المستخدم،
 * والاختبارات العامة (بدون دورة) متاحة لأي مستخدم مسجّل مثل الموقع.
 */
export async function canAccessQuiz(user: MobileUserRow, quiz: { courseId: string | null; isActive: boolean }) {
  if (!quiz.isActive) return false
  if (!quiz.courseId) return true
  const course = await db.query.courses.findFirst({ where: eq(courses.id, quiz.courseId) })
  if (!course) return false
  return ownsCourse(user, course)
}

/** كل الدورات المملوكة للمستخدم مع التقدم */
export async function ownedEnrollments(user: MobileUserRow) {
  const rows = await db.query.enrollments.findMany({
    where: and(eq(enrollments.userId, user.id), eq(enrollments.status, "active")),
    with: { course: { with: { instructor: { columns: { name: true } }, category: true } } },
    orderBy: [desc(enrollments.lastAccessedAt), desc(enrollments.updatedAt)],
  })
  const result: Array<{ enrollment: any; course: CourseRow }> = []
  for (const e of rows) {
    if (!e.course) continue
    if (await ownsCourse(user, e.course)) result.push({ enrollment: e, course: e.course })
  }
  return result
}

export async function courseModulesWithLessons(courseId: string) {
  const mods = await db.query.modules.findMany({
    where: eq(modules.courseId, courseId),
    orderBy: [asc(modules.orderIndex)],
    with: {
      lessons: {
        orderBy: [asc(lessons.orderIndex)],
        columns: { id: true, titleAr: true, titleEn: true, durationMinutes: true, isPreview: true, type: true, quizConfig: true, status: true },
      },
    },
  })
  // دروس قديمة بدون وحدة
  const orphan = await db.query.lessons.findMany({
    where: and(eq(lessons.courseId, courseId)),
    orderBy: [asc(lessons.orderIndex)],
    columns: { id: true, titleAr: true, titleEn: true, durationMinutes: true, isPreview: true, type: true, quizConfig: true, status: true, moduleId: true },
  })
  const inModules = new Set(mods.flatMap((m: any) => m.lessons.map((l: any) => l.id)))
  const loose = orphan.filter((l: any) => !l.moduleId && !inModules.has(l.id))
  const all = [...mods]
  if (loose.length) all.push({ id: `loose-${courseId}`, titleAr: "دروس الدورة", titleEn: "Lessons", lessons: loose } as any)
  return all.filter((m: any) => m.lessons.length > 0)
}

export function toLessonSummary(l: any, completed: Set<string>) {
  return {
    id: l.id,
    title: ar(l.titleAr, l.titleEn),
    durationSec: (l.durationMinutes ?? 0) * 60,
    isFree: Boolean(l.isPreview),
    completed: completed.has(l.id),
    type: l.type,
  }
}

export async function userStats(user: MobileUserRow) {
  const owned = await ownedEnrollments(user)
  const certs = await db.select({ c: count() }).from(certificates).where(eq(certificates.userId, user.id))
  const minutes = owned.reduce((sum, o) => sum + Math.round(((o.course.duration ?? 0) * (o.enrollment.progress ?? 0)) / 100), 0)
  return {
    learningHours: Math.round(minutes / 6) / 10,
    completedCourses: owned.filter((o) => (o.enrollment.progress ?? 0) >= 100).length,
    certificates: Number(certs[0]?.c ?? 0),
  }
}

export function toMe(user: MobileUserRow, stats?: { learningHours: number; completedCourses: number; certificates: number }) {
  const prefs = (user.preferences as any) || {}
  const mobile = prefs.mobile || {}
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: absoluteUrl(user.avatarUrl),
    track: user.headline || null,
    memberSince: user.createdAt ? String(new Date(user.createdAt).getFullYear()) : null,
    onboarded: Boolean(mobile.onboarding),
    emailVerified: Boolean(mobile.emailVerifiedAt),
    phoneNumber: user.phoneNumber ?? null,
    stats: stats ?? null,
    preferences: {
      appearance: mobile.appearance ?? "system",
      addressForm: mobile.addressForm ?? "neutral",
      downloadsWifiOnly: mobile.downloadsWifiOnly ?? true,
    },
  }
}

export async function courseReviews(courseId: string) {
  const rows = await db.query.reviews.findMany({
    where: and(eq(reviews.courseId, courseId), eq(reviews.isPublished, true)),
    orderBy: [desc(reviews.createdAt)],
    limit: 20,
  })
  const userIds = [...new Set(rows.map((r: any) => r.userId))] as string[]
  const names = userIds.length
    ? new Map((await db.query.users.findMany({ where: inArray(users.id, userIds), columns: { id: true, name: true } })).map((u: any) => [u.id, u.name]))
    : new Map()
  const total = rows.length || 1
  const breakdown = [5, 4, 3, 2, 1].map((star) => rows.filter((r: any) => r.rating === star).length / total)
  return {
    breakdown,
    reviews: rows
      .filter((r: any) => r.comment && r.comment.trim())
      .slice(0, 5)
      .map((r: any) => ({ id: r.id, name: names.get(r.userId) ?? "متعلّم", rating: r.rating, body: r.comment })),
  }
}

export async function categoryList() {
  return db.query.categories.findMany({ orderBy: [asc(categories.nameAr)] })
}

/** نص بسيط من محتوى HTML/Markdown */
export function plainText(html?: string | null) {
  if (!html) return ""
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h\d|li)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/** أول كتلة كود في المحتوى (``` أو <pre>) */
export function firstCodeBlock(content?: string | null) {
  if (!content) return null
  const md = content.match(/```(\w+)?\n([\s\S]*?)```/)
  if (md) return { language: (md[1] || "code").toUpperCase(), code: md[2].trim() }
  const pre = content.match(/<pre[^>]*>(?:<code[^>]*>)?([\s\S]*?)(?:<\/code>)?<\/pre>/i)
  if (pre) return { language: "CODE", code: plainText(pre[1]) }
  return null
}
