import { sql, type SQL } from "drizzle-orm"

import { eraProjects } from "./era-projects"

export const projects = Object.fromEntries(eraProjects.map(({ id, name }) => [id, name]))
type Connection = { execute(query: SQL): Promise<{ rows: Record<string, unknown>[] }> }
export const pollIsOpen = sql`(is_open AND (closes_at IS NULL OR closes_at > statement_timestamp()))`

export async function configurePoll(db: Connection, open: boolean, minutes: number | null) {
  if (typeof open !== "boolean" || (minutes !== null && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440))) {
    throw new Error("Invalid voting duration")
  }
  await db.execute(sql`UPDATE neon_era_poll SET is_open=${open},
    closes_at=statement_timestamp() + ${open ? minutes : null}::integer * interval '1 minute' WHERE id=1`)
}

export async function castVote(db: Connection, voter: string, rawName: unknown, project: unknown) {
  const name = typeof rawName === "string" ? rawName.trim().replace(/\s+/gu, " ") : ""
  if (name.length > 120 || !/^[\p{L}][\p{L}\p{M}'’-]*(?: [\p{L}][\p{L}\p{M}'’-]*)+$/u.test(name)
      || typeof project !== "string" || !Object.prototype.hasOwnProperty.call(projects, project)) return "invalid"
  // Hold a shared lock until the insert finishes, so closing the poll cannot race a ballot.
  const { rows } = await db.execute(sql`
    WITH gate AS (SELECT is_open, closes_at FROM neon_era_poll WHERE id=1 FOR SHARE),
    ballot AS (INSERT INTO neon_era_votes(voter_id, full_name, project)
      SELECT u.id, ${name}, ${project} FROM users u, gate
      WHERE u.id=${voter} AND u.is_active AND gate.is_open AND (gate.closes_at IS NULL OR gate.closes_at > clock_timestamp())
      ON CONFLICT(voter_id) DO NOTHING RETURNING voter_id)
    SELECT CASE WHEN EXISTS(SELECT FROM ballot) THEN 'saved'
      WHEN EXISTS(SELECT FROM neon_era_votes WHERE voter_id=${voter}) THEN 'duplicate'
      WHEN NOT EXISTS(SELECT FROM gate WHERE is_open AND (closes_at IS NULL OR closes_at > clock_timestamp())) THEN 'closed'
      WHEN NOT EXISTS(SELECT FROM users WHERE id=${voter} AND is_active) THEN 'unauthorized'
      ELSE 'duplicate' END AS result`)
  return String(rows[0].result)
}

export async function voteTotals(db: Connection) {
  const { rows } = await db.execute(sql`SELECT ${pollIsOpen} AS is_open, extract(epoch from closes_at)*1000 AS deadline, v.project, count(v.project)::int AS n
    FROM neon_era_poll p LEFT JOIN neon_era_votes v ON true WHERE p.id=1 GROUP BY p.is_open,p.closes_at,v.project`)
  if (!rows.length) throw new Error("Missing poll configuration")
  const items = Object.entries(projects).map(([id, name]) => ({
    id, name, votes: Number(rows.find(r => r.project === id)?.n ?? 0),
  }))
  const total = items.reduce((sum, p) => sum + p.votes, 0)
  const high = Math.max(...items.map(p => p.votes))
  const open = rows[0].is_open === true
  return { open, deadline: rows[0].deadline == null ? null : Number(rows[0].deadline), total, items: items.map(p => ({ ...p, percent: total ? Math.round(1000 * p.votes / total) / 10 : 0 })),
    winners: open || !total ? [] : items.filter(p => p.votes === high).map(p => p.name) }
}
