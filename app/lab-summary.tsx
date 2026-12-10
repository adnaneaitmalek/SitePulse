import { categoryLabels, type AuditSnapshot } from "./lib/audits/contract";
import { ReportScale } from "./report-scale";

const supportingCategories = ["accessibility", "best-practices", "seo"] as const;
const categoryDescriptions = {
  accessibility: "Common barriers to using the page.",
  "best-practices": "Common browser and page setup issues.",
  seo: "Basic checks for search visibility.",
};

const scoreRatings = { good: "Good", fair: "Needs improvement", poor: "Poor" };

const metricExplanations: Record<string, string> = {
  "largest-contentful-paint": "How long it took for the largest visible image or block of text to appear. This helps explain when the main content felt ready.",
  "first-contentful-paint": "How long it took for the first text, image, or other visible content to appear.",
  "cumulative-layout-shift": "How much visible content moved unexpectedly during the test. Zero means Lighthouse recorded no unexpected shifts.",
  "total-blocking-time": "How much time long tasks kept the browser busy during loading. This helps diagnose a sluggish page during the lab test.",
  "speed-index": "How quickly the visible area filled in during the test. Lower values mean the page appeared more quickly.",
};

function scoreBand(score: number) {
  return score >= 90 ? "good" : score >= 50 ? "fair" : "poor";
}

export function LabSummary({ lab }: { lab: AuditSnapshot["lab"] }) {
  const performance = lab.scores.performance === null ? null : Math.round(lab.scores.performance * 100);

  return (
    <section id="audit-scores" className="audit-section" aria-labelledby="lab-title" tabIndex={-1}>
      <div className="audit-section-heading">
        <h3 id="lab-title">Lighthouse lab results</h3>
        <p>One controlled test · Lighthouse {lab.lighthouseVersion}</p>
      </div>
      <div className="audit-scoreboard">
        <div className="audit-primary">
          <h4>Performance</h4>
          {performance === null ? (
            <>
              <p className="audit-score-missing">Unavailable</p>
              <p className="audit-primary-copy">Lighthouse didn’t return a performance score for this run.</p>
            </>
          ) : (
            <>
              <p className="audit-score"><strong>{performance}</strong><span>{" / 100"}</span></p>
              <p className={`audit-rating audit-rating--${scoreBand(performance)}`}>{scoreRatings[scoreBand(performance)]}</p>
              <ReportScale value={performance} maximum={100} first={50} second={90} highIsGood />
              <div className="audit-score-ticks" aria-hidden="true"><span>0</span><span>50</span><span>90</span><span>100</span></div>
            </>
          )}
        </div>
        <dl className="audit-category-list">
          {supportingCategories.map((category) => {
            const value = lab.scores[category];
            const score = value === null ? null : Math.round(value * 100);
            return (
              <div key={category}>
                <dt>{categoryLabels[category]}<span>{categoryDescriptions[category]}</span></dt>
                <dd>
                  {score === null ? <span className="audit-missing">Unavailable</span> : (
                    <>
                      <strong>{score} <small>/ 100</small></strong>
                      <span className={`audit-rating audit-rating--${scoreBand(score)}`}>{scoreRatings[scoreBand(score)]}</span>
                    </>
                  )}
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
      <details className="audit-help">
        <summary>How Lighthouse scores work</summary>
        <p>Each category has a separate score. Scores of 90–100 are good, 50–89 need improvement, and 0–49 are poor. Results can vary between tests. Automated accessibility checks cover only some barriers.</p>
      </details>
    </section>
  );
}

export function LabMeasurements({ metrics }: { metrics: AuditSnapshot["lab"]["metrics"] }) {
  return (
    <section id="audit-measurements" className="audit-section" aria-labelledby="measurement-title" tabIndex={-1}>
      <div className="audit-section-heading">
        <h3 id="measurement-title">Lab measurements</h3>
        <p>Measured during the Lighthouse run</p>
      </div>
      {metrics.length === 0 ? <p className="audit-empty">Lighthouse didn’t return individual measurements for this run.</p> : (
        <div className="audit-measurement-list">
          {metrics.map(({ id, label, value, unit }) => (
            <details key={id} className="audit-measurement">
              <summary>
                <span>{label}</span>
                <strong>{value.toLocaleString("en", { maximumFractionDigits: unit === "ms" ? 0 : 3 })}{unit === "ms" && " ms"}</strong>
              </summary>
              <p>{metricExplanations[id] ?? "This value was recorded during the controlled Lighthouse test."}</p>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}
