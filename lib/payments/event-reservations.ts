import { streamRequest } from "@/lib/payments/stream"

export const EVENT_HOLD_MS = 30 * 60_000
const SETTLEMENT_GRACE_MS = 15 * 60_000

export function eventCapacityExceeded(error: unknown): boolean {
  for (let depth = 0; error && typeof error === "object" && depth < 4; depth++) {
    const item = error as { code?: string; message?: string; cause?: unknown }
    if (item.code === "P0001" && item.message?.includes("Event ticket capacity exceeded")) return true
    error = item.cause
  }
  return false
}

export async function expiredAndUnpaid(orderId: string, linkId: string, request = streamRequest, now = Date.now()) {
  const get = (path: string) => request<any>(path, { method: "GET", signal: AbortSignal.timeout(3500) })
  const link = await get(`/payment_links/${encodeURIComponent(linkId)}`)
  const expiry = Date.parse(link?.valid_until ?? "")
  if (link?.id !== linkId || link.custom_metadata?.order_id !== orderId ||
      !Number.isFinite(expiry) || expiry + SETTLEMENT_GRACE_MS > now ||
      !["ACTIVE", "INACTIVE"].includes(link.status) ||
      ![0, "0"].includes(link.amount_collected_in_smallest_unit)) return false
  const invoices = await get(`/invoices?payment_link_id=${encodeURIComponent(linkId)}&limit=1`)
  return Array.isArray(invoices?.data) && invoices.data.length === 0 &&
    invoices.pagination?.total_count === 0 && invoices.pagination?.has_next_page === false
}
