import { NextResponse } from "next/server"
import { getMobileUser, handler } from "@/lib/mobile/auth"
import { lessonCounts, ownedEnrollments, publishedCourses, toCourseSummary } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

/** الكتالوج العام مع البحث والفلترة حسب المسار (اسم التصنيف) */
export const GET = handler(async (req: Request) => {
  const url = new URL(req.url)
  const q = (url.searchParams.get("q") || "").trim().toLowerCase()
  const track = (url.searchParams.get("track") || "").trim()
  const price = url.searchParams.get("price")

  const user = await getMobileUser(req)
  const ownedIds = new Set(user ? (await ownedEnrollments(user)).map((o) => o.course.id) : [])

  let list = await publishedCourses()
  if (q) {
    list = list.filter((c) =>
      [c.titleAr, c.titleEn, c.subtitleAr, c.subtitleEn, c.category?.nameAr, c.category?.nameEn, c.instructor?.name]
        .some((v) => (v || "").toLowerCase().includes(q)),
    )
  }
  if (track) list = list.filter((c) => c.category?.nameAr === track || c.category?.nameEn === track || c.category?.slug === track)

  const counts = await lessonCounts(list.map((c) => c.id))
  let items = list.map((c) => toCourseSummary(c, { lessonsCount: counts.get(c.id), owned: ownedIds.has(c.id) }))
  if (price === "free") items = items.filter((i) => i.price.isFree)
  if (price === "paid") items = items.filter((i) => !i.price.isFree)
  return NextResponse.json({ items, nextCursor: null })
})
