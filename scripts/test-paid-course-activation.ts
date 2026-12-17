import test from "node:test"
import assert from "node:assert/strict"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { activateOrderCourses } from "../lib/payments/activate-order-courses"

test("confirmed orders activate only the buyer's purchased courses and recover on replay", async () => {
  const pg = new PGlite()
  const db = drizzle(pg)
  try {
    await pg.exec(`CREATE TABLE users(id int primary key);
      CREATE TABLE orders(id text primary key, user_id int, status text);
      CREATE TABLE order_items(order_id text, course_id int);
      CREATE TABLE enrollments(user_id int,course_id int,status text,progress int default 0);
      INSERT INTO users VALUES (1),(2);
      INSERT INTO orders VALUES ('purchase',1,'pending'),('cancelled',2,'cancelled');
      INSERT INTO order_items VALUES ('purchase',10),('purchase',10),('purchase',11),('purchase',NULL),('cancelled',12);`)
    await activateOrderCourses(db, "purchase")
    await activateOrderCourses(db, "cancelled")
    assert.deepEqual((await pg.query("select * from enrollments")).rows, [])
    await pg.exec("update orders set status='paid' where id='purchase'; insert into enrollments values(1,11,'inactive',70)")
    await Promise.all([activateOrderCourses(db, "purchase"), activateOrderCourses(db, "purchase")])
    assert.deepEqual((await pg.query("select * from enrollments order by course_id")).rows, [
      { user_id: 1, course_id: 10, status: "active", progress: 0 },
      { user_id: 1, course_id: 11, status: "active", progress: 70 },
    ])
  } finally { await pg.close() }
})
