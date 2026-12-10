import { readDocumentOutcome } from "./lib/audits/document-outcome";
import type { AuditSnapshot } from "./lib/audits/contract";
import { Icon } from "./ui-icon";

export function DocumentNotice({ lab }: { lab: AuditSnapshot["lab"] }) {
  const outcome = readDocumentOutcome(lab);
  const failure = outcome.state === "unsuccessful";
  const exact = outcome.statusCode === null ? undefined : `HTTP ${outcome.statusCode}`;
  const title = failure
    ? exact ? `Tested document returned ${exact}` : "Tested document returned an unsuccessful HTTP response"
    : outcome.state === "unverified"
      ? "Document HTTP status unavailable"
      : exact ? `Tested document returned ${exact}` : "Lighthouse’s HTTP status check passed";
  const detail = failure
    ? "These Lighthouse scores describe the response Google received. They may measure an error page instead of the intended content."
    : outcome.state === "unverified"
      ? "This report has no verified status for the main document. The scores alone cannot confirm the page loaded successfully."
      : undefined;

  return (
    <section className={`document-notice document-notice--${outcome.state}`} aria-label="Document outcome">
      <Icon name={outcome.state === "passed" ? "check" : "alert"} />
      <div><p><strong>{title}</strong></p>{detail && <p>{detail}</p>}</div>
    </section>
  );
}
