import type { ReactNode } from "react";
import { categoryLabels, savingMetrics, type Finding, type ResourceSample } from "./lib/audits/contract";
import { hasSavings, savingsLabels, type RecommendationRow, type ReportRecommendations } from "./lib/audits/recommendations";
import { checkGuidance } from "./lib/audits/recommendation-guide";
import { Icon } from "./ui-icon";

const number = new Intl.NumberFormat("en", { maximumFractionDigits: 1 });

function duration(value: number) {
  if (value > 0 && value < 0.1) return "<0.1 ms";
  return value >= 1000 ? number.format(value / 1000) + " s" : number.format(value) + " ms";
}

function bytes(value: number) {
  if (value < 1024) return number.format(value) + " B";
  return number.format(value / 1024) + " KiB";
}

function savingEstimates(evidence: Finding["evidence"]) {
  const estimates = savingMetrics.flatMap((metric) => {
    const value = evidence.metricSavings?.[metric];
    return value && value > 0 ? [{ label: savingsLabels[metric], value: duration(value), short: metric }] : [];
  });
  const legacyTime = evidence.estimatedSavingsMs;
  const byteEstimate = evidence.estimatedSavingsBytes;

  return [
    ...estimates,
    ...(!estimates.length && legacyTime && legacyTime > 0
      ? [{ label: "Overall time (legacy estimate)", value: duration(legacyTime), short: "overall" }] : []),
    ...(byteEstimate && byteEstimate > 0 ? [{ label: "Transfer size", value: bytes(byteEstimate), short: "" }] : []),
  ];
}

function GuidanceLink({ href }: { href: string }) {
  return <a className="recommendation-link" href={href} target="_blank" rel="noreferrer">
    Official guidance <Icon name="external" /><span className="visually-hidden"> (opens in a new tab)</span>
  </a>;
}

export function RecommendationLead({ model, children }: { model: ReportRecommendations; children: ReactNode }) {
  const { first, outcome, responseAction } = model;
  if (responseAction) {
    return (
      <section className="audit-panel recommendation-lead recommendation-lead--response" aria-labelledby="recommendation-lead-title">
        <div className="audit-section-heading">
          <p className="audit-label">First action</p>
          <h2 id="recommendation-lead-title">{responseAction.title}</h2>
          <ol className="recommendation-steps">{responseAction.steps.map((step) => <li key={step}>{step}</li>)}</ol>
        </div>
        <GuidanceLink href={responseAction.source} />
      </section>
    );
  }
  if (!first?.action) return null;
  const [estimate] = savingEstimates(first.finding.evidence);

  return (
    <section className="audit-panel recommendation-lead" aria-labelledby="recommendation-lead-title">
      <div className="audit-section-heading">
        <p className="audit-label">{outcome.state === "unverified" ? "First lab finding" : "Start here"} <span>·</span> {categoryLabels[first.finding.category]}</p>
        <h2 id="recommendation-lead-title">{first.title}</h2>
        <p>{first.action.observation} {first.action.effect}</p>
      </div>
      <div className="recommendation-lead-side">
        {estimate && <div className="recommendation-lead-estimate">
          <strong>{estimate.value}</strong>
          <span>{estimate.short === "overall" ? "Estimated overall time savings" : estimate.label === "Transfer size" ? "Estimated transfer savings" : "Estimated savings · " + estimate.label}</span>
        </div>}
        {children}
      </div>
    </section>
  );
}

function ResourceEvidence({ samples }: { samples: ResourceSample[] }) {
  return (
    <div className="recommendation-resources">
      <h4>Sample affected resources</h4>
      <ul className="recommendation-resource-list">
        {samples.map((sample) => (
          <li key={sample.kind + sample.label}>
            <code>{sample.label}</code>
            <span className="recommendation-resource-data">
              {sample.cacheLifetimeMs !== undefined && <span>{duration(sample.cacheLifetimeMs)} cache lifetime</span>}
              {sample.wastedBytes !== undefined && <span>{bytes(sample.wastedBytes)} estimated savings</span>}
              {sample.wastedMs !== undefined && <span>{duration(sample.wastedMs)} reported time</span>}
              {sample.mainThreadTime !== undefined && <span>{duration(sample.mainThreadTime)} main thread time</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function FindingRow({ row, unsuccessful }: { row: RecommendationRow; unsuccessful: boolean }) {
  const { finding, title, action } = row;
  const estimates = unsuccessful ? [] : savingEstimates(finding.evidence);
  const [estimate] = estimates;
  const confirmedChecks = unsuccessful ? [] : (finding.evidence.failedChecks ?? []).map((key) => checkGuidance[key]).filter(Boolean);
  const steps = confirmedChecks.length ? confirmedChecks.map((check) => check.step) : action?.steps;
  const samples = unsuccessful
    ? finding.evidence.samples?.map(({ kind, label }) => ({ kind, label }))
    : finding.evidence.samples;
  return (
    <details className="audit-measurement recommendation-row">
      <summary>
        <span>{title}</span>
        {action && estimate ? <span className="recommendation-row-estimate">Est. {estimate.value}{estimate.short && " " + estimate.short}</span>
          : !action ? <span className="recommendation-row-type">Technical finding</span> : <span />}
      </summary>
      <div className="recommendation-detail">
        <div>
          {action ? <>
            <h4>What Lighthouse found</h4>
            <p>{action.observation} {action.effect}</p>
            <h4>How to address it</h4>
            <ol className="recommendation-steps">{steps?.map((step) => <li key={step}>{step}</li>)}</ol>
            <GuidanceLink href={action.source} />
          </> : <p>{unsuccessful
            ? "This check describes the response Lighthouse received. Confirm the intended page loads before acting on these findings."
            : finding.score === null ? "Lighthouse reported evidence for this check."
              : "Lighthouse flagged this check. SitePulse has no verified remediation for this audit."}</p>}
        </div>
        <div className="recommendation-evidence">
          <h4>Lighthouse evidence</h4>
          <dl>
            <div><dt>Audit</dt><dd><code>{finding.id}</code></dd></div>
            {!action && finding.score !== null && <div><dt>Check score</dt><dd>{number.format(finding.score * 100)} / 100</dd></div>}
            {estimates.map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value} estimated</dd></div>)}
          </dl>
          {!!confirmedChecks.length && <ul className="recommendation-checks">
            {confirmedChecks.map(({ label }) => <li key={label}>{label}</li>)}
          </ul>}
          {samples?.length ? <ResourceEvidence samples={samples} />
            : <p>No resource examples are available in this report.</p>}
        </div>
      </div>
    </details>
  );
}

export function AuditRecommendations({ model }: { model: ReportRecommendations }) {
  const { groups, outcome } = model;
  const unsuccessful = outcome.state === "unsuccessful";
  const anyRows = groups.some(({ rows }) => rows.length);
  const clean = !unsuccessful && !anyRows && groups.every(({ coverage }) => coverage === "complete");
  const anyEstimates = !unsuccessful && groups.some(({ rows }) => rows.some(({ finding }) => hasSavings(finding.evidence)));

  return (
    <section id="audit-recommendations" className="audit-panel audit-recommendations" aria-labelledby="recommendations-title" tabIndex={-1}>
      <header className="audit-section-heading">
        <p className="audit-label">Lighthouse lab run</p>
        <h2 id="recommendations-title">Recommendations</h2>
        <p>{unsuccessful ? "Review the document response first. The findings below describe the response Lighthouse tested."
          : anyEstimates ? "Lighthouse estimates are specific to this run and can overlap."
            : anyRows ? "Expand a finding to see what Lighthouse observed."
              : clean ? "No findings in the completed automated checks." : "Check which categories returned usable results."}</p>
      </header>
      {!clean && <div className="recommendation-groups">
        {groups.map(({ category, rows, coverage }) => (
          <section key={category} className="recommendation-group" aria-labelledby={"recommendation-" + category}>
            <header>
              <h3 id={"recommendation-" + category}>{categoryLabels[category]}</h3>
              {!!rows.length && <p>{rows.length} {rows.length === 1 ? "finding" : "findings"}</p>}
            </header>
            <div className="recommendation-group-body">
              {!rows.length && <p>{coverage === "complete" ? "No findings in the completed automated checks."
                : coverage === "partial" ? "No findings in the available checks. Some checks are missing."
                  : "Finding coverage is unavailable for this category."}</p>}
              {!!rows.length && coverage === "partial" && <p>Showing the available findings. Coverage is incomplete.</p>}
              {rows.map((row) => <FindingRow key={row.finding.id} row={row} unsuccessful={unsuccessful} />)}
            </div>
          </section>
        ))}
      </div>}
    </section>
  );
}
