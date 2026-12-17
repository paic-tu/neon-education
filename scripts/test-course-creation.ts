import { test } from "node:test"
import assert from "node:assert/strict"
import Module from "node:module"
import { randomUUID } from "node:crypto"
import { NextRequest } from "next/server"

test("course creation validates pricing and links paid courses before saving", async () => {
  const teacher = randomUUID(), remote = randomUUID()
  const actor = { id: teacher, role: "admin" }
  const writes: any[] = [], calls: { method: string; path: string; body?: any }[] = []
  let rejectPayment = false, rejectWrite = false
  const db = {
    query: {
      users: { findFirst: async () => ({ role: "instructor", isActive: true }) },
      courses: { findFirst: async () => undefined },
    },
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
    insert: () => ({ values: (row: any) => ({ returning: async () => {
      if (rejectWrite) throw new Error("simulated persistence failure")
      writes.push(row)
      return [row]
    } }) }),
  }
  const mocks: Record<string, unknown> = {
    "@/lib/db": { db },
    "@/lib/rbac/require-permission": { requirePermission: async () => actor },
    "@/lib/audit/audit-logger": { logAudit: async () => {} },
    "@/lib/payments/stream": { streamRequest: async (path: string, init: RequestInit) => {
      const body = init.body && JSON.parse(String(init.body))
      calls.push({ path, method: init.method!, body })
      if (rejectPayment) throw new Error("simulated provider failure")
      return { id: remote, ...body }
    } },
  }
  const loader = Module as any
  const load = loader._load
  try {
    loader._load = function (key: string, ...args: unknown[]) {
      return Object.hasOwn(mocks, key) ? mocks[key] : load.call(this, key, ...args)
    }
    const { POST } = await import("../app/api/admin/courses/route")
    const submit = (fields: Record<string, unknown>) => POST(new NextRequest("http://localhost/api/admin/courses", {
      method: "POST", body: JSON.stringify({ titleEn: "Course", titleAr: "دورة", descriptionEn: "Course description",
        descriptionAr: "وصف الدورة التعليمية", instructorId: teacher, isPublished: true, isLive: true, ...fields }),
    }))
    assert.equal((await submit({ isFree: true })).status, 200)
    assert.equal(writes[0].streamProductId, null)
    assert.equal(writes[0].isLive, true)
    assert.equal(writes[0].isApproved, true)
    assert.equal((await submit({ isFree: false, price: 0 })).status, 400)
    assert.equal((await submit({ isFree: false, price: 10.123 })).status, 400)
    assert.equal(calls.length, 0)
    actor.role = "instructor"
    assert.equal((await submit({ instructorId: randomUUID() })).status, 403)
    const paid = { isFree: false, price: 42.25, streamProductId: randomUUID() }
    const res = await submit(paid)
    assert.equal((await res.json()).id, writes[1].id)
    assert.equal(writes[1].streamProductId, remote)
    assert.equal(writes[1].isApproved, false)
    assert.equal(writes[1].isPublished, false)
    assert.deepEqual(calls[0], { path: "/products", method: "POST", body: { name: "Course", type: "ONE_OFF", currency: "SAR", price: "42.25" } })
    rejectPayment = true
    assert.equal((await submit(paid)).status, 502)
    rejectPayment = false
    rejectWrite = true
    assert.equal((await submit(paid)).status, 500)
    assert.equal(calls.at(-1)?.path, `/products/${remote}`)
    assert.equal(calls.at(-1)?.method, "DELETE")
    assert.equal(writes.length, 2)
  } finally { loader._load = load }
})
