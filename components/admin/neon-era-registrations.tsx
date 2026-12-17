import { sql } from "drizzle-orm"
import { db } from "@/lib/db"

export async function NeonEraRegistrations({ lang }: { lang: string }) {
  const ar = lang === "ar"
  const text = (arabic: string, english: string) => ar ? arabic : english
  const { rows } = await db.execute(sql`
    WITH registrations AS (
      SELECT o.user_id, CASE
        WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(i.selected_add_ons) a
          WHERE a->>'id' = '4f063d3c-1aee-428c-8282-268129e01436'
             OR upper(replace(a->>'nameEn', ' ', '')) = 'ERAPASS+') THEN 'plus'
        WHEN EXISTS (SELECT 1 FROM jsonb_array_elements(i.selected_add_ons) a
          WHERE a->>'id' = '3e4620ca-f918-414a-b483-8636d2d102c2'
             OR upper(replace(a->>'nameEn', ' ', '')) = 'ERAPASS') THEN 'standard'
        WHEN jsonb_array_length(i.selected_add_ons) = 0 THEN 'none'
        ELSE 'other' END AS tier
      FROM event_tickets t
      JOIN order_items i ON i.id = t.order_item_id
      JOIN orders o ON o.id = i.order_id
      WHERE t.product_id = '290a10d8-68da-4235-a1c1-7f224ba03a09'
        AND t.revoked_at IS NULL AND o.status IN ('paid', 'shipped', 'delivered')
    )
    SELECT coalesce(tier, 'total') AS tier, count(*)::int AS tickets,
           count(DISTINCT user_id)::int AS buyers
    FROM registrations GROUP BY GROUPING SETS ((tier), ())
  `)
  const counts = (key: string) => rows.find((r: { tier: string }) => r.tier === key) ?? { tickets: 0, buyers: 0 }
  const tiers = [
    ["standard", "ERA PASS"], ["plus", "ERA PASS +"],
    ["none", text("بدون خيار مسجّل", "No recorded selection")],
    ...(counts("other").tickets ? [["other", text("خيارات أخرى", "Other selections")]] : []),
  ]
  return (
    <section dir={ar ? "rtl" : "ltr"} aria-labelledby="era-registrations" className="mb-6 rounded-xl border bg-card p-5 text-card-foreground">
      <h2 id="era-registrations" className="text-lg font-semibold">{text("تسجيلات Neon Era", "Neon Era registrations")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{text("التذاكر المؤكدة فقط، دون الطلبات المعلّقة والتذاكر الملغاة.", "Confirmed tickets only. Pending orders and revoked tickets are excluded.")}</p>
      <table className="mt-4 w-full text-start text-sm tabular-nums">
        <thead><tr className="border-b">
          {[text("الفئة", "Pass"), text("المشترون", "Buyers"), text("التذاكر", "Tickets")].map(label => <th key={label} scope="col" className="p-2 text-start">{label}</th>)}
        </tr></thead>
        <tbody>{tiers.map(([key, label]) => <tr key={key} className="border-b">
          <th scope="row" className="p-2 text-start font-normal"><bdi>{label}</bdi></th>
          <td className="p-2">{counts(key).buyers}</td><td className="p-2">{counts(key).tickets}</td>
        </tr>)}</tbody>
        <tfoot><tr className="font-semibold"><th scope="row" className="p-2 text-start">{text("الإجمالي", "Total")}</th>
          <td className="p-2">{counts("total").buyers}</td><td className="p-2">{counts("total").tickets}</td>
        </tr></tfoot>
      </table>
    </section>
  )
}
