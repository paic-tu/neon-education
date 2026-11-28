import { NextResponse } from "next/server"
import { z } from "zod"
import { handler, issueTokens, unauthorized, userFromRefreshToken } from "@/lib/mobile/auth"
import { toMe } from "@/lib/mobile/data"

export const dynamic = "force-dynamic"

const Body = z.object({ refreshToken: z.string().min(10) })

export const POST = handler(async (req: Request) => {
  const parsed = Body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return unauthorized()
  const user = await userFromRefreshToken(parsed.data.refreshToken)
  if (!user) return unauthorized()
  const tokens = await issueTokens(user.id)
  return NextResponse.json({ ...tokens, user: toMe(user) })
})
