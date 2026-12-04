import { EraVoting } from "@/components/admin/era-voting"
import { getEraVoteReport } from "@/lib/actions/era-vote"

export const dynamic = "force-dynamic"

export default async function AdminVotingPage({ params }: { params: Promise<{lang: string}> }) {
  return <EraVoting ar={(await params).lang === "ar"} initial={await getEraVoteReport()} />
}
