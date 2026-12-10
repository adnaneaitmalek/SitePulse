"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FieldSummary } from "./field-summary";
import { LabSummary } from "./lab-summary";
import { runJourney, useJourney } from "./lib/audit-journey";
import { SiteHeader } from "./site-header";

export function AuditJourneyView({ id, mode }: { id: string; mode: "analyzing" | "report" }) {
  const journey = useJourney(id);
  const router = useRouter();
  const status = journey?.status;
  useEffect(() => {
    if (mode !== "analyzing") return;
    if (status === "queued") void runJourney(id);
    if (status === "complete") router.replace(`/report/${id}`);
  }, [id, mode, router, status]);

  if (mode === "report" && journey?.status === "complete") {
    const { report } = journey;
    return (
      <>
        <SiteHeader reportUrl={report.requestedUrl} />
        <main id="main" tabIndex={-1} className="frame report-workspace">
          <header className="workspace-intro">
            <h1>Page report</h1>
            <p className="checked-url">{report.requestedUrl}</p>
          </header>
          <div className="audit-summary">
            <LabSummary report={report} />
            <FieldSummary field={report.field} />
          </div>
        </main>
      </>
    );
  }

  const missing = journey === null;
  const pending = mode === "analyzing" && (status === "queued" || status === "running");
  const failure = mode === "analyzing" && journey?.status === "failed" ? journey : null;
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame">
        <section className="analysis" aria-labelledby="analysis-title">
          <h1 id="analysis-title">{failure ? "Analysis couldn’t finish" : missing || (mode === "report" && journey)
            ? "Report unavailable" : pending ? "Analyzing your page" : "Opening report"}</h1>
          {journey && <p className="analysis-target">
            <span>{journey.device === "mobile" ? "Mobile" : "Desktop"} test</span>
            <span className="checked-url">{journey.url}</span>
          </p>}
          {pending && <div className="analysis-progress" aria-hidden="true"><span /></div>}
          {pending ? <WaitingMessage /> : <p className="analysis-message" role="status">
            {failure?.message ?? (missing ? "Analysis reports are available in the browser tab where they were run."
              : mode === "report" && journey ? "This analysis hasn’t produced a report yet." : "Checking this tab for your report…")}
          </p>}
          {failure && (
            <div className="recovery">
              <RetryButton key={failure.retryAt} retryAt={failure.retryAt} id={id} />
              <Link className="back-link" href={`/?edit=${id}`}>Edit address</Link>
            </div>
          )}
          {missing && <Link className="back-link" href="/">Start a new analysis</Link>}
          {mode === "report" && journey && <Link className="back-link" href={`/analyzing/${id}`}>Open analysis</Link>}
          {pending && <Link className="back-link" href="/">Back to start</Link>}
        </section>
      </main>
    </>
  );
}

function WaitingMessage() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 20_000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <p className="analysis-message" role="status">
      {slow ? "Still waiting for the audit. You can leave and return using browser history."
        : "Waiting for the Lighthouse audit and any available Chrome visitor data."}
    </p>
  );
}

function RetryButton({ retryAt, id }: { retryAt: number; id: string }) {
  const [waiting, setWaiting] = useState(() => retryAt > Date.now());
  useEffect(() => {
    const timer = window.setTimeout(() => setWaiting(false), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);
  return (
    <button className="action" type="button" disabled={waiting} onClick={() => void runJourney(id, true)}>
      {waiting ? "Retry shortly" : "Retry analysis"}
    </button>
  );
}
