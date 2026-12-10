import type { AuditReport } from "./lib/audits/contract";
import { hasPageQuery } from "./lib/page-address";

export const queryAnalysisReloadWarning =
  "This address has query parameters. Reloading discards the analysis and its report.";

export function ReportReloadNotice({ report }: { report: AuditReport }) {
  if (!hasPageQuery(report.requestedUrl) && !hasPageQuery(report.finalUrl)) return null;
  return <p className="form-help">An address in this test has query parameters. Reloading discards this report.</p>;
}
