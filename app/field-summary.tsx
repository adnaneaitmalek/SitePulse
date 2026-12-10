import { coreWebVitals, type CruxRating, type FieldData } from "./lib/audits/contract";
import { ReportScale } from "./report-scale";

const metricOrder = ["lcp", "inp", "cls"] as const;
const meanings = {
  lcp: "Time until the largest visible image or text appears.",
  inp: "How quickly the page visibly responds to a tap, click, or key press.",
  cls: "How much the page layout moves unexpectedly.",
};
const ratings: Record<CruxRating, string> = {
  good: "Good",
  "needs-improvement": "Needs improvement",
  poor: "Poor",
};
const assessments = {
  pass: "Meets all three Core Web Vitals targets.",
  fail: "One or more Core Web Vitals need attention.",
  incomplete: "At least one metric is missing, so there’s no overall assessment.",
};

const collectionDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const shortCollectionDate = new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" });

function formatValue(value: number, unit: "ms" | "unitless") {
  return value.toLocaleString("en") + (unit === "ms" ? " ms" : "");
}

function FieldDetails({ field }: { field: Extract<FieldData, { status: "available" }> }) {
  const { firstDate, lastDate } = field.collectionPeriod;
  const startFormat = firstDate.slice(0, 4) === lastDate.slice(0, 4) ? shortCollectionDate : collectionDate;

  return (
    <>
      <div className="audit-field-context">
        <div>
          <p><strong>{field.scope === "origin" ? "Whole site" : "Page"} · {field.formFactor === "PHONE" ? "Phone" : "Desktop"}</strong></p>
          <p className="checked-url">{field.address}</p>
          {field.scope === "origin" && <p>Page-level data is unavailable. These measurements cover the whole site.</p>}
        </div>
        <div className="audit-field-period">
          <p>28-day collection window</p>
          <p><time dateTime={firstDate}>{startFormat.format(new Date(firstDate))}</time>{" to "}
            <time dateTime={lastDate}>{collectionDate.format(new Date(lastDate))}</time></p>
        </div>
      </div>
      <div className="audit-vitals-heading">
        <p className="audit-assessment">{field.scope === "origin" && "Whole-site assessment. "}{assessments[field.assessment]}</p>
        <p>For each metric, about 75% of measured experiences were at or below the value shown.</p>
      </div>
      <dl className="audit-field-list">
        {metricOrder.map((id) => {
          const definition = coreWebVitals[id];
          const metric = field.metrics[id];
          const maximum = definition.poor * 2;
          return (
            <div key={id} className="audit-field-row">
              <dt>{definition.label}<span>{meanings[id]}</span></dt>
              <dd className="audit-metric-value">
                {metric ? (
                  <>
                    <strong>{formatValue(metric.p75, metric.unit)}</strong>
                    <span className={`audit-rating audit-rating--${metric.rating === "needs-improvement" ? "fair" : metric.rating}`}>{ratings[metric.rating]}</span>
                  </>
                ) : <span className="audit-missing">Unavailable</span>}
              </dd>
              {metric && (
                <dd className="audit-metric-scale">
                  <ReportScale value={metric.p75} maximum={maximum} first={definition.good} second={definition.poor} />
                  <p><span>Good ≤ {formatValue(definition.good, definition.unit)}</span><span>Poor &gt; {formatValue(definition.poor, definition.unit)}</span></p>
                </dd>
              )}
            </div>
          );
        })}
      </dl>
      <details className="audit-help">
        <summary>How to read visitor data</summary>
        <p>The marker shows the measured value across the good, needs improvement, and poor ranges. Measurements above the scale appear at its end. Each metric has its own scale.</p>
      </details>
    </>
  );
}

export function FieldSummary({ field }: { field: FieldData }) {
  return (
    <section id="audit-field" className="audit-panel" aria-labelledby="field-title" tabIndex={-1}>
      <div className="audit-section-heading">
        <p className="audit-label">Real-world visits</p>
        <h2 id="field-title">Chrome visitor data</h2>
        <p>Real visits measured by the Chrome UX Report</p>
      </div>
      <div className="audit-field">
        {field.status === "available" && <FieldDetails field={field} />}
        {field.status === "no-data" && (
          <p className="audit-empty">The Chrome UX Report has no visitor data for this page or its site on {field.formFactor === "PHONE" ? "phones" : "desktop devices"}.</p>
        )}
        {field.status === "unavailable" && (
          <p className="audit-empty">{field.reason === "not-configured"
            ? "Chrome visitor data isn’t enabled for this deployment."
            : "Chrome visitor data is temporarily unavailable. You can still use the Lighthouse lab results."}</p>
        )}
      </div>
    </section>
  );
}
