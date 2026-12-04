"use server"

import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { requireEventUser } from "@/lib/events"
import { castVote, configurePoll, voteTotals } from "@/lib/era-vote"

export async function submitEraVote(_: string, form: FormData) {
  const session = await auth()
  if (!session?.user?.id) return "unauthorized"
  try {
    return await castVote(db, session.user.id, form.get("fullName"), form.get("project"))
  } catch { return "error" }
}

export async function getEraVoteReport() {
  await requireEventUser(true)
  return voteTotals(db)
}

export async function setEraVoteOpen(open: boolean, minutes: number | null = null) {
  await requireEventUser(true)
  await configurePoll(db, open, minutes)
  return voteTotals(db)
}
