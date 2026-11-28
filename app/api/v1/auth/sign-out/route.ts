import { handler, revokeSession } from "@/lib/mobile/auth"

export const dynamic = "force-dynamic"

/**
 * تسجيل الخروج: يحذف جلسة هذا الجهاز من الخادم، فيُرفض توكن الوصول وتوكن التجديد فورًا.
 * يقبل توكن الوصول في الهيدر، و/أو refreshToken في الجسم (لو انتهى توكن الوصول).
 */
export const POST = handler(async (req: Request) => {
  const header = req.headers.get("authorization") || ""
  const access = header.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? null
  const body = (await req.json().catch(() => null)) as { refreshToken?: unknown } | null
  const refresh = typeof body?.refreshToken === "string" && body.refreshToken.length <= 4096 ? body.refreshToken : null
  await revokeSession({ access, refresh })
  return new Response(null, { status: 204 })
})
