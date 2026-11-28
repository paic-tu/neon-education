import { NextResponse } from "next/server"
import { desc, eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { certificates } from "@/lib/db/schema"
import { getMobileUser, handler, unauthorized } from "@/lib/mobile/auth"
import { ar } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://neonedu.org").replace(/\/+$/, "")

export const GET = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const rows = await db.query.certificates.findMany({
    where: eq(certificates.userId, user.id),
    with: { course: true },
    orderBy: [desc(certificates.issuedAt)],
  })
  return NextResponse.json({
    items: rows.map((c: any) => ({
      id: c.certificateNumber,
      courseId: c.courseId,
      courseTitle: c.course ? ar(c.course.titleAr, c.course.titleEn) : ar(c.titleAr, c.titleEn),
      holderName: user.name,
      issuedAt: new Date(c.issuedAt).toISOString().slice(0, 10),
      verifyUrl: `${APP_URL}/ar/verify?cert=${encodeURIComponent(c.certificateNumber)}`,
      status: c.status,
    })),
  })
})
