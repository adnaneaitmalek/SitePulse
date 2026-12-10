import Link from "next/link";
import type { AuditReport } from "./lib/audits/contract";
import { FieldSummary } from "./field-summary";
import { LabMeasurements, LabSummary } from "./lab-summary";
import "./audit-report.css";

const runTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function AuditReportView({ report }: { report: AuditReport }) {
  return (
    <article id="audit-report" className="audit-summary" aria-labelledby="audit-title" tabIndex={-1}>
      <header className="audit-header">
        <div>
          <p className="audit-label">Page report</p>
          <h1 id="audit-title">{new URL(report.finalUrl).hostname}</h1>
          <p className="checked-url">{report.finalUrl}</p>
          {report.requestedUrl !== report.finalUrl && (
            <p className="audit-redirect">Redirected from <span className="checked-url">{report.requestedUrl}</span></p>
          )}
        </div>
        <dl className="audit-meta">
          <div><dt>Test device</dt><dd>{report.device === "mobile" ? "Mobile" : "Desktop"}</dd></div>
          <div><dt>Tested at</dt><dd><time dateTime={report.lab.runAt}>{runTime.format(new Date(report.lab.runAt))} UTC</time></dd></div>
          <div><dt>Result type</dt><dd>{report.cache === "hit" ? "Cached result" : report.cache === "coalesced" ? "Shared run" : "New test"}</dd></div>
        </dl>
      </header>
      <nav className="audit-nav" aria-label="Audit sections">
        <a href="#audit-scores">Scores</a>
        <a href="#audit-field">Visitor data</a>
        <a href="#audit-measurements">Lab measurements</a>
      </nav>
      <LabSummary lab={report.lab} />
      <FieldSummary field={report.field} />
      <LabMeasurements metrics={report.lab.metrics} />
      <footer className="audit-footer">
        <Link href="/methodology">About the data <span aria-hidden="true">↗</span></Link>
      </footer>
    </article>
  );
}
