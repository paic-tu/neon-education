import assert from "node:assert/strict"
import { test } from "node:test"
import { expiredAndUnpaid, eventCapacityExceeded } from "../lib/payments/event-reservations"

const now = Date.now()
const link = { id: "link", custom_metadata: { order_id: "order" }, status: "ACTIVE",
  valid_until: new Date(now - 16 * 60_000).toISOString(), amount_collected_in_smallest_unit: 0 }
const empty = { data: [], pagination: { total_count: 0, has_next_page: false } }
const check = (remote: unknown, invoices: unknown = empty) => expiredAndUnpaid("order", "link",
  async <T>(path: string) => (path.startsWith("/payment_links/") ? remote : invoices) as T, now)

test("release requires an expired matching link, settlement grace and explicit zero invoices", async () => {
  assert.equal(await check(link), true)
  for (const change of [{ id: "other" }, { custom_metadata: {} }, { status: "COMPLETED" },
    { valid_until: null }, { valid_until: new Date(now).toISOString() },
    { amount_collected_in_smallest_unit: 1 }, { amount_collected_in_smallest_unit: null }]) {
    assert.equal(await check({ ...link, ...change }), false)
  }
  for (const invoices of [{}, { ...empty, data: [{}] }, { ...empty, pagination: { total_count: 1 } }]) {
    assert.equal(await check(link, invoices), false)
  }
})

test("only the capacity guard error triggers reconciliation", () => {
  assert(eventCapacityExceeded({ cause: { code: "P0001", message: "Event ticket capacity exceeded" } }))
  assert(!eventCapacityExceeded({ code: "P0001", message: "Event ticket order is not allowed" }))
})
