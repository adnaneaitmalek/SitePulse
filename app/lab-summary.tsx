import type { CSSProperties } from "react";
import { categories, categoryLabels, type AuditSnapshot } from "./lib/audits/contract";
import { readDocumentOutcome } from "./lib/audits/document-outcome";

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
  const failed = readDocumentOutcome(lab).state === "unsuccessful";
  return (
    <section id="audit-scores" className="audit-panel" aria-labelledby="lab-title" tabIndex={-1}>
      <div className="audit-section-heading">
        <p className="audit-label">Controlled test</p>
        <h2 id="lab-title">Lighthouse lab results</h2>
        <p>Lighthouse {lab.lighthouseVersion}{failed ? " · Scores for the returned document" : ""}</p>
      </div>
      <dl className="audit-scoreboard">
        {categories.map((category) => {
          const value = lab.scores[category];
          const score = value === null ? null : Math.round(value * 100);
          const band = score === null ? null : scoreBand(score);
          const hero = category === "performance";
          return (
            <div className={hero ? "audit-score-feature" : "audit-score-cell"} key={category}>
              <dt>{categoryLabels[category]}</dt>
              <dd>
                {score === null || band === null ? (
                  <span className="audit-missing">Unavailable</span>
                ) : (
                  <>
                    <span className="audit-score"><strong>{score}</strong><small>{" / 100"}</small></span>
                    <span className={`audit-rating audit-rating--${band}`}>{scoreRatings[band]}</span>
                    <span aria-hidden="true" className={`score-visual score-visual--${band}`}
                      style={{ "--score-position": `${score}%` } as CSSProperties} />
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <details className="audit-help">
        <summary>How Lighthouse scores work</summary>
        <p>Each category has a separate score. Scores of 90–100 are good, 50–89 need improvement, and 0–49 are poor. Results can vary between tests. Accessibility checks for common barriers, best practices checks browser and page setup, and SEO checks basic search visibility. Automated checks cover only some issues.</p>
      </details>
    </section>
  );
}

export function LabMeasurements({ metrics }: { metrics: AuditSnapshot["lab"]["metrics"] }) {
  return (
    <section id="audit-measurements" className="audit-panel audit-evidence" aria-labelledby="measurement-title" tabIndex={-1}>
      <div className="audit-section-heading">
        <p className="audit-label">Controlled test evidence</p>
        <h2 id="measurement-title">Lab measurements</h2>
        <p>Open a measurement to see what it means.</p>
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
