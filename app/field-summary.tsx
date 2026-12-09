import { coreWebVitals, type CruxRating, type FieldData } from "./lib/audits/contract";

const ratings: Record<CruxRating, string> = {
  good: "Good",
  "needs-improvement": "Needs improvement",
  poor: "Poor",
};

function FieldDetails({ field }: { field: Extract<FieldData, { status: "available" }> }) {
  const { firstDate, lastDate } = field.collectionPeriod;
  const assessment = field.assessment === "pass" ? "Meets all three Core Web Vitals targets."
    : field.assessment === "fail" ? "Doesn’t meet all three Core Web Vitals targets."
    : "At least one metric is missing, so there’s no overall assessment.";

  return (
    <>
      <p>{field.scope === "origin" ? "Whole site" : "Page"} · {field.formFactor === "PHONE" ? "Phone" : "Desktop"}</p>
      <p className="checked-url">{field.address}</p>
      {field.scope === "origin" && <p>Page-level data is unavailable. These measurements cover the whole site.</p>}
      <p className="collection-window">28-day collection window · <time dateTime={firstDate}>{firstDate}</time>{" "}to{" "}
        <time dateTime={lastDate}>{lastDate}</time>
      </p>
      <p>For each metric, 75% of measured experiences were at or below the value shown.</p>
      <dl className="lab-scores">
        {Object.entries(coreWebVitals).map(([id, definition]) => {
          const metric = field.metrics[id as keyof typeof coreWebVitals];
          return (
            <div key={id}>
              <dt>{definition.label}</dt>
              <dd>
                {metric ? <>{metric.p75.toLocaleString("en")}{metric.unit === "ms" && " ms"} · {ratings[metric.rating]}</>
                  : "Unavailable"}
              </dd>
            </div>
          );
        })}
      </dl>
      <p>{assessment}</p>
    </>
  );
}

export function FieldSummary({ field }: { field: FieldData }) {
  return (
    <section className="result-section" aria-labelledby="field-title">
      <h2 id="field-title">Chrome visitor data</h2>
      {field.status === "available" && <FieldDetails field={field} />}
      {field.status === "no-data" && (
        <p>CrUX has no visitor data for this page or its site on {field.formFactor === "PHONE" ? "phones" : "desktop devices"}.</p>
      )}
      {field.status === "unavailable" && (
        <p>{field.reason === "not-configured"
          ? "Chrome visitor data isn’t enabled for this deployment."
          : "Chrome visitor data is temporarily unavailable. The Lighthouse lab results are still available."}</p>
      )}
    </section>
  );
}
