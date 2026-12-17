import { type NextRequest, NextResponse } from "next/server"
import { db } from "@/lib/db"
import { categories, courses, users } from "@/lib/db/schema"
import { randomUUID } from "node:crypto"
import { ForbiddenError, UnauthorizedError } from "@/lib/rbac/errors"
import { discardNewStorePaymentProduct, StorePaymentError, syncStorePaymentProduct } from "@/lib/payments/store-product"
import { eq, desc, getTableColumns } from "drizzle-orm"
import { requirePermission } from "@/lib/rbac/require-permission"
import { logAudit, type AuditResource } from "@/lib/audit/audit-logger"
import { z } from "zod"

function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-+/g, "-")
}

const createCourseSchema = z.object({
  titleEn: z.string().trim().min(1).max(255),
  titleAr: z.string().trim().min(1).max(255),
  descriptionEn: z.string().trim().min(10),
  descriptionAr: z.string().trim().min(10),
  subtitleEn: z.string().max(255).optional(),
  subtitleAr: z.string().max(255).optional(),
  language: z.enum(["ar", "en"]).default("ar"),
  requirements: z.array(z.string()).default([]),
  learningOutcomes: z.array(z.string()).default([]),
  tags: z.array(z.string()).default([]),
  instructorId: z.string().uuid("Valid instructor required"),
  categoryId: z.string().uuid().optional().nullable(),
  difficulty: z.enum(["beginner", "intermediate", "advanced"]).default("beginner"),
  duration: z.coerce.number().int().min(0).default(0),
  price: z.number().finite().min(0).max(99999999.99).multipleOf(0.01).default(0),
  isLive: z.boolean().default(false),
  isFree: z.boolean().default(true),
  isPublished: z.boolean().default(false),
  thumbnailUrl: z.string().optional().or(z.literal("")).nullable(),
  videoUrl: z.string().optional().or(z.literal("")).nullable(),
}).refine(d => d.isFree ? d.price === 0 : d.price > 0, { path: ["price"], message: "Invalid course price" })

export async function POST(req: NextRequest) {
  const id = randomUUID()
  let paymentId: string | null = null
  try {
    const actor = await requirePermission("courses:write")

    const body = await req.json().catch(() => null)
    const parseResult = createCourseSchema.safeParse(body)

    if (!parseResult.success) {
      return NextResponse.json({ error: "Validation failed", details: parseResult.error.flatten() }, { status: 400 })
    }

    const data = parseResult.data
    if (actor.role === "instructor" && data.instructorId !== actor.id) throw new ForbiddenError()
    const teacher = await db.query.users.findFirst({ where: eq(users.id, data.instructorId), columns: { role: true, isActive: true } })
    if (!teacher?.isActive || !["admin", "instructor"].includes(teacher.role)) {
      return NextResponse.json({ error: "Invalid instructor" }, { status: 400 })
    }
    if (data.categoryId && !await db.query.categories.findFirst({ where: eq(categories.id, data.categoryId), columns: { id: true } })) {
      return NextResponse.json({ error: "Invalid category" }, { status: 400 })
    }

    // Generate unique slug
    let baseSlug = slugify(data.titleEn) || slugify(data.titleAr)
    if (!baseSlug) baseSlug = `course-${Date.now()}`
    
    let finalSlug = baseSlug
    
    // Check for existing slug
    const existing = await db.select().from(courses).where(eq(courses.slug, finalSlug)).limit(1)
    
    if (existing.length > 0) {
      finalSlug = `${baseSlug.slice(0, 218)}-${id}`
    }

    if (!data.isFree) paymentId = (await syncStorePaymentProduct({ name: data.titleEn, price: data.price.toFixed(2) })).id
    const approved = actor.role === "admin" || actor.role === "manager"
    const result = await db
      .insert(courses)
      .values({
        id,
        titleEn: data.titleEn,
        titleAr: data.titleAr,
        subtitleEn: data.subtitleEn || null,
        subtitleAr: data.subtitleAr || null,
        descriptionEn: data.descriptionEn,
        descriptionAr: data.descriptionAr,
        language: data.language,
        requirements: data.requirements,
        learningOutcomes: data.learningOutcomes,
        tags: data.tags,
        slug: finalSlug,
        instructorId: data.instructorId,
        categoryId: data.categoryId || null,
        difficulty: data.difficulty,
        duration: data.duration,
        price: data.price.toFixed(2),
        streamProductId: paymentId,
        isLive: data.isLive,
        isApproved: approved,
        approvedBy: approved ? actor.id : null,
        approvedAt: approved ? new Date() : null,
        isFree: data.isFree,
        isPublished: approved && data.isPublished,
        thumbnailUrl: data.thumbnailUrl || null,
        previewVideoUrl: data.videoUrl || null,
      })
      .returning()

    const course = result[0]

    await logAudit({
      action: "create",
      resource: "course" as AuditResource,
      resourceId: course.id,
      changes: { after: course },
    })

    // Return only the id field for redirect to work properly
    return NextResponse.json({ id: course.id })
  } catch (error: any) {
    if (error instanceof UnauthorizedError || error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: error instanceof UnauthorizedError ? 401 : 403 })
    }
    if (error instanceof StorePaymentError) return NextResponse.json({ error: error.message }, { status: 502 })
    if (paymentId) {
      // A lost INSERT response does not mean the insert failed.
      try {
        const saved = await db.query.courses.findFirst({ where: eq(courses.id, id), columns: { streamProductId: true } })
        if (saved?.streamProductId === paymentId) return NextResponse.json({ id })
        await discardNewStorePaymentProduct(paymentId)
      } catch { console.error("Course payment linkage needs reconciliation", id) }
    }
    return NextResponse.json({ error: "Failed to create course" }, { status: 500 })
  }
}

export async function GET(req: NextRequest) {
  try {
    await requirePermission("courses:read")

    const limit = Math.min(Number.parseInt(req.nextUrl.searchParams.get("limit") || "50") || 50, 100)
    const offset = Number.parseInt(req.nextUrl.searchParams.get("offset") || "0") || 0

    const result = await db
      .select({
        ...getTableColumns(courses),
        instructorName: users.name,
      })
      .from(courses)
      .leftJoin(users, eq(courses.instructorId, users.id))
      .orderBy(desc(courses.updatedAt))
      .limit(limit)
      .offset(offset)

    return NextResponse.json(result)
  } catch (error: any) {
    console.error("[v0] Failed to fetch courses:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
