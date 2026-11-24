import { test } from "node:test"
import assert from "node:assert/strict"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { EventMapLink } from "../components/event-map-link"
import { eventProductFields } from "../lib/event-product-validation"
import { storeItemFormSchema } from "../lib/store-item-form-validation"
import { z } from "zod"
import { PGlite } from "@electric-sql/pglite"
import { readFileSync } from "node:fs"
import { join } from "node:path"

const mapUrl = "https://maps.app.goo.gl/EvBiV9ySLVDvHSaeA?g_st=ic"

test("Neon Era ticket maps link uses the exact supplied URL and protects the referrer", () => {
  const html = renderToStaticMarkup(createElement(EventMapLink, { mapUrl, isAr: true }))
  assert.ok(html.includes('href="https://maps.app.goo.gl/EvBiV9ySLVDvHSaeA?g_st=ic"'))
  assert.ok(html.includes("موقع الفعالية على خرائط Google"))
  assert.ok(html.includes('target="_blank"'))
  assert.ok(html.includes('rel="noopener noreferrer"'))
  assert.ok(html.includes('referrerPolicy="no-referrer"') || html.includes('referrerpolicy="no-referrer"'))
})

test("the English ticket has a clear maps label", () => {
  const html = renderToStaticMarkup(createElement(EventMapLink, { mapUrl, isAr: false }))
  assert.ok(html.includes("Event Location on Google Maps"))
})

test("venue card is one accessible link with localized direction and keyboard focus styling", () => {
  for (const isAr of [true, false]) {
    const html = renderToStaticMarkup(createElement(EventMapLink, { mapUrl, isAr }))
    assert.equal((html.match(/<a /g) ?? []).length, 1)
    assert.ok(!html.includes("<button"))
    assert.ok(html.includes(`dir="${isAr ? "rtl" : "ltr"}"`))
    assert.ok(html.includes("focus-visible:ring-2"))
    assert.ok(html.includes(isAr ? "يفتح في تبويب جديد" : "Opens in a new tab"))
    assert.ok(html.includes("min-w-0"))
  }
})

test("other events do not inherit Neon Era's venue", () => {
  assert.equal(renderToStaticMarkup(createElement(EventMapLink, { isAr: true })), "")
  assert.equal(renderToStaticMarkup(createElement(EventMapLink, { mapUrl: null, isAr: true })), "")
  assert.equal(renderToStaticMarkup(createElement(EventMapLink, { mapUrl: "", isAr: true })), "")
})

test("API and form validation accept clearing links and reject unsafe or misleading links", () => {
  const apiSchema = z.object(eventProductFields)
  const form = {
    nameAr: "فعالية نيون", nameEn: "Neon", descriptionAr: "تفاصيل الفعالية",
    descriptionEn: "Event details", price: 1, stock: 20,
    categoryId: "290a10d8-68da-4235-a1c1-7f224ba03a09", productType: "physical",
  }
  for (const value of [mapUrl, "", "  "]) {
    assert.ok(apiSchema.safeParse({ eventMapUrl: value }).success)
    assert.ok(storeItemFormSchema(true).safeParse({ ...form, eventMapUrl: value }).success)
  }
  for (const value of ["javascript:alert(1)", "https://maps.app.goo.gl.evil.com/abc", "http://maps.google.com",
    "https://user:pass@maps.app.goo.gl/abc", "not a url"]) {
    assert.ok(!apiSchema.safeParse({ eventMapUrl: value }).success)
    assert.ok(!storeItemFormSchema(false).safeParse({ ...form, eventMapUrl: value }).success)
    assert.equal(renderToStaticMarkup(createElement(EventMapLink, { mapUrl: value, isAr: true })), "")
  }
})

test("migration preserves the current venue and does not restore a link cleared by the admin", async () => {
  const db = new PGlite()
  try {
    await db.exec(`CREATE TABLE products (id UUID PRIMARY KEY, product_type TEXT);
      INSERT INTO products VALUES ('290a10d8-68da-4235-a1c1-7f224ba03a09', 'event_ticket'),
        ('290a10d8-68da-4235-a1c1-7f224ba03a08', 'event_ticket');`)
    const migration = readFileSync(join(process.cwd(), "lib/db/migrations/0018_add_event_map_url.sql"), "utf8")
    await db.exec(migration)
    const rows = await db.query<{ event_map_url: string | null }>("SELECT event_map_url FROM products ORDER BY id DESC")
    assert.equal(rows.rows[0].event_map_url, mapUrl)
    assert.equal(rows.rows[1].event_map_url, null)
    await db.exec("UPDATE products SET event_map_url = NULL")
    await db.exec(migration)
    const cleared = await db.query<{ count: number }>("SELECT COUNT(*)::int AS count FROM products WHERE event_map_url IS NOT NULL")
    assert.equal(cleared.rows[0].count, 0)
  } finally {
    await db.close()
  }
})
