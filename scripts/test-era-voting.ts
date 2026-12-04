import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { PGlite } from "@electric-sql/pglite"
import { drizzle } from "drizzle-orm/pglite"
import { randomUUID } from "node:crypto"
import { castVote, configurePoll, voteTotals } from "../lib/era-vote"

test("NEON ERA: poll lifecycle, unique ballot, private tally and tied awards", async () => {
  const pg = new PGlite()
  try {
    const db = drizzle(pg)
    await pg.exec("create table users(id uuid primary key, is_active boolean default true)")
    const migration = readFileSync("lib/db/migrations/0019_neon_era_voting.sql", "utf8")
    await pg.exec(migration)
    await pg.exec(readFileSync("lib/db/migrations/0020_neon_era_poll_deadline.sql", "utf8"))
    const [a,b,c] = [randomUUID(),randomUUID(),randomUUID()]
    await pg.query("insert into users values ($1,true),($2,true),($3,false)", [a,b,c])
    assert.equal((await voteTotals(db)).items.length, 7)
    assert.deepEqual((await voteTotals(db)).winners, [])
    assert.equal(await castVote(db,a,"أحمد علي","awj"), "closed")
    await assert.rejects(configurePoll(db,true,0))
    await configurePoll(db,true,15)
    assert.ok((await voteTotals(db)).deadline! > Date.now())
    assert.equal(await castVote(db,a,"أحمد","oasis"), "invalid")
    assert.equal(await castVote(db,a,"أحمد علي","unknown"), "invalid")
    assert.equal(await castVote(db,c,"أحمد علي","awj"), "unauthorized")
    assert.deepEqual((await Promise.all([castVote(db,a,"أحمد علي","awj"),castVote(db,a,"اسم آخر","awj")])).sort(), ["duplicate","saved"])
    assert.deepEqual((await voteTotals(db)).winners, [])
    await pg.exec("update neon_era_poll set closes_at=now()-interval '1 second'")
    assert.equal((await voteTotals(db)).open, false)
    assert.deepEqual((await voteTotals(db)).winners, ["سوار أَوْج – AWJ"])
    assert.equal(await castVote(db,b,"اسم آخر","wathq"), "closed")
    await configurePoll(db,true,null)
    assert.equal((await voteTotals(db)).deadline, null)
    assert.equal(await castVote(db,b,"اسم آخر","wathq"), "saved")
    await configurePoll(db,false,null)
    await pg.exec(migration)
    const result = await voteTotals(db)
    assert.equal(result.total, 2)
    assert.equal(result.items.find(p => p.id === "awj")?.percent, 50)
    assert.equal(result.winners.length, 2)
  } finally { await pg.close() }
})
