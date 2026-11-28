import { NextResponse } from "next/server"
import { getMobileUser, handler, unauthorized } from "@/lib/mobile/auth"
import { ownedEnrollments } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

/** معرّفات الدورات المملوكة (أي مصدر: الموقع، مجانية، أو التطبيق) */
export const GET = handler(async (req: Request) => {
  const user = await getMobileUser(req)
  if (!user) return unauthorized()
  const owned = await ownedEnrollments(user)
  return NextResponse.json({ items: owned.map((o) => o.course.id) })
})
