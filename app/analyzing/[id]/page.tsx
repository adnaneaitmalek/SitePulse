import type { Metadata } from "next";
import { AuditJourneyView } from "../../audit-journey-view";

export const metadata: Metadata = { title: "Analysis", robots: { index: false, follow: false } };

export default async function Analyzing({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AuditJourneyView id={id} mode="analyzing" />;
}
