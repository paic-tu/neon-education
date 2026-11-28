import { NextResponse } from "next/server"
import { z } from "zod"
import { clientIp, handler, rateLimited, rotateRefreshToken, tooManyRequests, unauthorized } from "@/lib/mobile/auth"
import { toMe } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({ refreshToken: z.string().min(10).max(4096) })

/** تجديد التوكنات: كل refresh يُستخدم مرة واحدة ويرجع زوج جديد */
export const POST = handler(async (req: Request) => {
  if (rateLimited(`refresh:ip:${clientIp(req)}`, 60, 15 * 60)) return tooManyRequests()
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return unauthorized()
  const result = await rotateRefreshToken(parsed.data.refreshToken)
  if (!result) return unauthorized()
  return NextResponse.json({ ...result.tokens, user: toMe(result.user) })
})
