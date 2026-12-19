import { CandidatesView } from "@/components/candidates/candidates-view";

export const metadata = { title: "Candidates", description: "Applicants, call status and scores for the current screening round." };

export default function Home() {
  return <CandidatesView />;
}
