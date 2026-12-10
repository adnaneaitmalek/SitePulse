import Link from "next/link";
import { useEffect, type ReactNode } from "react";
import type { AuditReport } from "./lib/audits/contract";
import { displayPageAddress } from "./lib/page-address";
import { DocumentNotice } from "./document-notice";
import { AuditRecommendations, RecommendationLead } from "./audit-recommendations";
import { reportRecommendations } from "./lib/audits/recommendations";
import { Icon } from "./ui-icon";
import { ReportReloadNotice } from "./query-reload-notice";
import { FieldSummary } from "./field-summary";
import { LabMeasurements, LabSummary } from "./lab-summary";
import "./audit-report.css";
import "./audit-recommendations.css";

const runTime = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const resultSource = {
  hit: ["Cached result", "Reused from the original test shown here."],
  coalesced: ["Shared run", "Joined a matching test already in progress."],
  miss: ["New test", "Lighthouse ran for this analysis."],
} as const;

export function AuditReportView({ report }: { report: AuditReport }) {
  const [source, sourceDetail] = resultSource[report.cache];
  const recommendations = reportRecommendations(report.lab);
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
          <ReportReloadNotice report={report} />
        </div>
        <dl className="audit-meta">
          <div><dt>Device</dt><dd>{report.device === "mobile" ? "Mobile" : "Desktop"}</dd></div>
          <div><dt>Tested at</dt><dd><time dateTime={report.lab.runAt}>{runTime.format(new Date(report.lab.runAt))} UTC</time></dd></div>
          <div><dt>Source run</dt><dd>{source}</dd><dd className="audit-meta-detail">{sourceDetail}</dd></div>
        </dl>
      </header>
      <DocumentNotice lab={report.lab} />
      <ReportSections />
      <RecommendationLead model={recommendations}>
        <ReportSectionLink className="recommendation-link" fragment="#audit-recommendations">
          Review findings <Icon name="forward" />
        </ReportSectionLink>
      </RecommendationLead>
      <div className="audit-overview">
        <LabSummary lab={report.lab} />
        <FieldSummary field={report.field} />
      </div>
      <AuditRecommendations model={recommendations} />
      <LabMeasurements metrics={report.lab.metrics} />
      <footer className="audit-footer">
        <Link href="/methodology">About the data</Link>
      </footer>
    </article>
  );
}

const reportSections = [
  { fragment: "#audit-scores", label: "Scores" },
  { fragment: "#audit-field", label: "Visitor data" },
  { fragment: "#audit-recommendations", label: "Recommendations" },
  { fragment: "#audit-measurements", label: "Lab measurements" },
] as const;

function revealSection(fragment: string) {
  if (!reportSections.some((section) => section.fragment === fragment)) return;
  const target = document.getElementById(fragment.slice(1));
  target?.scrollIntoView();
  target?.focus({ preventScroll: true });
}

function ReportSectionLink({ fragment, children, className }: {
  fragment: (typeof reportSections)[number]["fragment"];
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link className={className} href={fragment} prefetch={false} onNavigate={(event) => {
      event.preventDefault();
      // Next's History API integration keeps the current report route state on this entry.
      if (window.location.hash !== fragment) window.history.pushState(null, "", fragment);
      revealSection(fragment);
    }}>{children}</Link>
  );
}

function ReportSections() {
  useEffect(() => {
    let frame = 0;
    function restoreSection() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => revealSection(window.location.hash));
    }
    restoreSection();
    window.addEventListener("popstate", restoreSection);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("popstate", restoreSection);
    };
  }, []);

  return (
    <nav className="audit-nav" aria-label="Audit sections">
      {reportSections.map(({ fragment, label }) => (
        <ReportSectionLink key={fragment} fragment={fragment}>{label}</ReportSectionLink>
      ))}
    </nav>
  );
}
