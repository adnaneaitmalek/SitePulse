import { displayPageAddress } from "./lib/page-address";
import { categories, categoryLabels, type AuditReport } from "./lib/audits/contract";

const timestamp = new Intl.DateTimeFormat("en", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function LabSummary({ report }: { report: AuditReport }) {
  return (
    <section className="result-section" aria-labelledby="lab-title">
      <h2 id="lab-title">Lighthouse lab results</h2>
      <p>Category scores are on a 0–100 scale and come from one controlled test.</p>
      <p className="checked-url">{displayPageAddress(report.finalUrl)}</p>
      {report.finalUrl !== report.requestedUrl && (
        <p className="checked-url">Requested address: {report.requestedUrl}</p>
      )}
      <p>
        {report.device === "mobile" ? "Mobile" : "Desktop"} · Lighthouse {report.lab.lighthouseVersion} ·{" "}
        <time dateTime={report.lab.runAt}>{timestamp.format(new Date(report.lab.runAt))} UTC</time>
        {report.cache === "hit" && " · Recent result"}
      </p>
      <dl className="lab-scores">
        {categories.map((category) => {
          const score = report.lab.scores[category];
          return (
            <div key={category}>
              <dt>{categoryLabels[category]}</dt>
              <dd>{score === null ? "Unavailable" : `${Math.round(score * 100)} / 100`}</dd>
            </div>
          );
        })}
      </dl>
      {report.lab.metrics.length > 0 && (
        <details>
          <summary>Lab measurements</summary>
          <dl className="lab-metrics">
            {report.lab.metrics.map(({ id, label, value, unit }) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd>{value.toLocaleString("en", { maximumFractionDigits: unit === "ms" ? 0 : 3 })}
                  {unit === "ms" && " ms"}
                </dd>
              </div>
            ))}
          </dl>
        </details>
      )}
    </section>
  );
}
