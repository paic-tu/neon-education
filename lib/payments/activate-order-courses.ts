import { sql } from "drizzle-orm"
import type { db } from "@/lib/db"

export async function activateOrderCourses(connection: typeof db, orderId: string) {
  // Serialize the webhook and buyer return by buyer, even on databases without
  // a unique buyer/course index. The second statement sees the previous commit.
  const lock = sql`SELECT u.id FROM users u JOIN orders o ON o.user_id = u.id
    WHERE o.id = ${orderId} AND o.status IN ('paid','shipped','delivered')
    FOR NO KEY UPDATE OF u`
  const activate = sql`WITH purchased AS (
    SELECT DISTINCT o.user_id, i.course_id FROM orders o JOIN order_items i ON i.order_id=o.id
    WHERE o.id=${orderId} AND o.status IN ('paid','shipped','delivered') AND i.course_id IS NOT NULL
  ), restored AS (
    UPDATE enrollments e SET status='active' FROM purchased p
    WHERE e.user_id=p.user_id AND e.course_id=p.course_id AND e.status NOT IN ('active','completed')
  )
  INSERT INTO enrollments (user_id, course_id, status)
  SELECT p.user_id, p.course_id, 'active' FROM purchased p
  WHERE NOT EXISTS (SELECT 1 FROM enrollments e WHERE e.user_id=p.user_id AND e.course_id=p.course_id)
  ON CONFLICT DO NOTHING`
  if (typeof connection.batch === "function") {
    await connection.batch([connection.execute(lock), connection.execute(activate)])
  } else {
    await connection.transaction(async (tx: typeof db) => {
      await tx.execute(lock)
      await tx.execute(activate)
    })
  }
}
