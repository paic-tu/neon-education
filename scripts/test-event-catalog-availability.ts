import { test } from "node:test"
import assert from "node:assert/strict"
import Module from "node:module"
import { PgDialect } from "drizzle-orm/pg-core"

test("catalog availability only deducts completed sales", async (t) => {
  const eventId = "dc480cb4-c01f-44b8-921b-3633ec744ec5"
  let items: any[] = [{ id: eventId, productType: "event_ticket", stockQuantity: 100 }]
  let sales: Array<{ status: string; quantity: number }> = [
    { status: "pending", quantity: 30 },
    { status: "paid", quantity: 4 },
    { status: "shipped", quantity: 2 },
    { status: "delivered", quantity: 1 },
    { status: "cancelled", quantity: 10 },
    { status: "refunded", quantity: 3 },
  ]
  let selectedStatuses: unknown[] = []
  let reads = 0
  const db = {
    query: { products: { findMany: async () => items } },
    select: () => {
      reads++
      const chain = {
        from: () => chain,
        innerJoin: () => chain,
        where: (condition: any) => {
          selectedStatuses = new PgDialect().sqlToQuery(condition).params
          return chain
        },
        groupBy: async () => [{
          productId: eventId,
          quantity: sales.filter((sale) => selectedStatuses.includes(sale.status))
            .reduce((sum, sale) => sum + sale.quantity, 0),
        }],
      }
      return chain
    },
  }
  const originalLoad = (Module as any)._load
  try {
    ;(Module as any)._load = function (request: string, ...args: unknown[]) {
      if (request === "@/lib/db") return { db }
      if (request === "next/cache") return { revalidatePath: () => {} }
      return originalLoad.call(this, request, ...args)
    }
    const { getAllStoreItems } = await import("../lib/db/queries")
    await t.test("pending and cancelled orders do not decrease the displayed number", async () => {
      const result = await getAllStoreItems("events")
      assert.equal(result[0].availableQuantity, 93)
      assert.ok(!selectedStatuses.includes("pending"))
      assert.ok(!selectedStatuses.includes("cancelled"))
      assert.ok(!selectedStatuses.includes("refunded"))
    })
    await t.test("completing payment deducts the exact ticket quantity", async () => {
      sales = [{ status: "pending", quantity: 3 }]
      assert.equal((await getAllStoreItems("events"))[0].availableQuantity, 100)
      sales[0].status = "paid"
      assert.equal((await getAllStoreItems("events"))[0].availableQuantity, 97)
    })
    await t.test("availability never becomes negative", async () => {
      sales = [{ status: "paid", quantity: 150 }]
      assert.equal((await getAllStoreItems("events"))[0].availableQuantity, 0)
    })
    await t.test("physical products retain their existing stock display", async () => {
      items = [{ id: eventId, productType: "physical", stockQuantity: 20 }]
      const before = reads
      const result = await getAllStoreItems("store")
      assert.equal(result[0].stockQuantity, 20)
      assert.equal(reads, before)
    })
  } finally {
    ;(Module as any)._load = originalLoad
  }
})
