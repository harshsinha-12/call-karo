import { Suspense } from "react";
import { ReportView } from "@/components/report/report-view";

export const metadata = { title: "Candidate report", description: "A scored first-round screening report." };

export default async function CandidatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <Suspense><ReportView id={id} /></Suspense>;
}
