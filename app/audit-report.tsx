import Link from "next/link";
import type { AuditReport } from "./lib/audits/contract";
import { displayPageAddress } from "./lib/page-address";
import { DocumentNotice } from "./document-notice";
import { FieldSummary } from "./field-summary";
import { LabMeasurements, LabSummary } from "./lab-summary";
import "./audit-report.css";

const runTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const resultSource = {
  hit: ["Cached result", "Reused from the original test shown here."],
  coalesced: ["Shared run", "Joined a matching test already in progress."],
  miss: ["New test", "Lighthouse ran for this analysis."],
} as const;

export function AuditReportView({ report }: { report: AuditReport }) {
  const [source, sourceDetail] = resultSource[report.cache];
  return (
    <article id="audit-report" className="audit-summary" aria-labelledby="audit-title" tabIndex={-1}>
      <header className="audit-header">
        <div className="audit-identity">
          <p className="audit-label">Performance report</p>
          <h1 id="audit-title">{new URL(report.finalUrl).hostname}</h1>
          <p className="checked-url">{displayPageAddress(report.finalUrl)}</p>
          {report.requestedUrl !== report.finalUrl && (
            <p className="audit-redirect">Requested <span className="checked-url">{displayPageAddress(report.requestedUrl)}</span></p>
          )}
        </div>
        <dl className="audit-meta">
          <div><dt>Device</dt><dd>{report.device === "mobile" ? "Mobile" : "Desktop"}</dd></div>
          <div><dt>Tested at</dt><dd><time dateTime={report.lab.runAt}>{runTime.format(new Date(report.lab.runAt))} UTC</time></dd></div>
          <div><dt>Source run</dt><dd>{source}</dd><dd className="audit-meta-detail">{sourceDetail}</dd></div>
        </dl>
      </header>
      <DocumentNotice lab={report.lab} />
      <nav className="audit-nav" aria-label="Audit sections">
        <a href="#audit-scores">Scores</a>
        <a href="#audit-field">Visitor data</a>
        <a href="#audit-measurements">Lab measurements</a>
      </nav>
      <div className="audit-overview">
        <LabSummary lab={report.lab} />
        <FieldSummary field={report.field} />
      </div>
      <LabMeasurements metrics={report.lab.metrics} />
      <footer className="audit-footer">
        <Link href="/methodology">About the data</Link>
      </footer>
    </article>
  );
}
