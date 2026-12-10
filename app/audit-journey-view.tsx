"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { DocumentNotice } from "./document-notice";
import { FieldSummary } from "./field-summary";
import { LabSummary } from "./lab-summary";
import { runJourney, useJourney } from "./lib/audit-journey";
import { displayPageAddress, hasPageQuery } from "./lib/page-address";
import { queryAnalysisReloadWarning, ReportReloadNotice } from "./query-reload-notice";
import { SiteHeader } from "./site-header";
import { Icon } from "./ui-icon";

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
        <SiteHeader reportUrl={report.finalUrl} />
        <main id="main" tabIndex={-1} className="frame report-workspace">
          <header className="workspace-intro">
            <h1>Page report</h1>
            <p className="checked-url">{displayPageAddress(report.finalUrl)}</p>
            <ReportReloadNotice report={report} />
          </header>
          <DocumentNotice lab={report.lab} />
          <div className="audit-summary">
            <LabSummary report={report} />
            <FieldSummary field={report.field} />
          </div>
        </main>
      </>
    );
  }

  const missing = journey === null;
  const hasQuery = Boolean(journey && hasPageQuery(journey.url));
  const pending = mode === "analyzing" && (status === "queued" || status === "running");
  const failure = mode === "analyzing" && journey?.status === "failed" ? journey : null;
  const title = failure?.resume ? "Reconnect to your analysis" : failure ? "Analysis couldn’t finish"
    : missing || (mode === "report" && journey) ? "Report unavailable"
    : pending ? "Analyzing your page" : "Opening report";
  const editHref = `/?edit=${id}`;

  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame analysis-frame">
        <section className={`analysis${pending ? " analysis--pending" : ""}`} aria-labelledby="analysis-title">
          <div className="analysis-content">
            <h1 id="analysis-title">{title}</h1>
            {journey && (
              <div className="analysis-target">
                <span><Icon name={journey.device} />{journey.device === "mobile" ? "Mobile" : "Desktop"} test</span>
                <p className="checked-url">{displayPageAddress(journey.url)}</p>
              </div>
            )}
            {pending ? (
              <p className="analysis-message">
                {hasQuery ? queryAnalysisReloadWarning : "Keep this tab open to receive the report."}{" "}
                Going back in SitePulse keeps the request running.
              </p>
            ) : (
              <p className="analysis-message" role="status">
                {failure?.message ?? (missing
                  ? "Reports are available in the tab where they ran. Reports with query parameters are lost on reload."
                  : mode === "report" && journey ? "This analysis hasn’t produced a report yet." : "Checking this tab for your report…")}
              </p>
            )}
            {failure && hasQuery && <p className="form-help">{queryAnalysisReloadWarning}</p>}
            {failure && (
              <div className="recovery">
                <RetryButton key={failure.retryAt} retryAt={failure.retryAt} resume={failure.resume} id={id} />
                <Link className="back-link" href={editHref}>Edit address</Link>
              </div>
            )}
            {missing && <Link className="back-link" href="/">Start a new analysis</Link>}
            {mode === "report" && journey && <Link className="back-link" href={`/analyzing/${id}`}>Open analysis</Link>}
            {pending && <Link className="back-link" href={editHref}><Icon name="back" /> Back to start</Link>}
          </div>
          {pending && <WaitingPanel startedAt={journey?.status === "running" ? journey.startedAt : undefined} />}
        </section>
      </main>
    </>
  );
}

function WaitingPanel({ startedAt }: { startedAt?: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = startedAt === undefined ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000));
  const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

  return (
    <div className="waiting-panel">
      <div className="waiting-visual" aria-hidden="true">
        <div className="waiting-lens"><i /><i /><i /><i /></div>
      </div>
      <div className="waiting-caption">
        <div>
          <p className="waiting-state">{startedAt === undefined ? "Starting test" : "Waiting for providers"}</p>
          <p className="waiting-message" role="status">
            {seconds >= 20 ? "Still waiting for the providers to respond."
              : "Waiting for the Lighthouse audit and any available Chrome visitor data."}
          </p>
        </div>
        <div className="waiting-elapsed">
          <span>Elapsed</span>
          <time dateTime={`PT${seconds}S`}>{elapsed}</time>
        </div>
      </div>
    </div>
  );
}

function RetryButton({ retryAt, resume, id }: { retryAt: number; resume?: boolean; id: string }) {
  const [waiting, setWaiting] = useState(() => retryAt > Date.now());
  useEffect(() => {
    const timer = window.setTimeout(() => setWaiting(false), Math.max(0, retryAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [retryAt]);
  return (
    <button className="action" type="button" disabled={waiting} onClick={() => void runJourney(id, true)}>
      {waiting ? "Retry shortly" : resume ? "Reconnect" : "Retry analysis"} <Icon name="forward" />
    </button>
  );
}
