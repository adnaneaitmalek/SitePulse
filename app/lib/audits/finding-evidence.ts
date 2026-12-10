import {
  categories, insightChecks, savingMetrics, type Category, type Finding, type FindingCoverage, type ResourceSample,
} from "./contract.ts";
import { record } from "./json.ts";

const findingsPerCategory = 16;
const samplesPerFinding = 3;
const sampledRows = 80;
const maxSampleLength = 200;
const validId = /^[a-z0-9-]{1,90}$/;
const samplesFields = ["wastedBytes", "wastedMs", "cacheLifetimeMs", "mainThreadTime"] as const;
const scoreMetrics = new Set([
  "first-contentful-paint", "largest-contentful-paint", "speed-index",
  "total-blocking-time", "cumulative-layout-shift", "interactive", "max-potential-fid",
]);

function quantity(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER
    ? value : null;
}

function positive(value: unknown): number | null {
  const number = quantity(value);
  return number !== null && number > 0 ? number : null;
}

function checkedScore(value: unknown): value is number {
  return typeof value === "number" && value >= 0 && value <= 1;
}

// Audit names are technical labels. Never keep provider prose, snippets or embedded addresses.
export function auditTitle(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 180 || !value.trim() ||
      /[/?#@%&<>=\x00-\x1f\x7f]/u.test(value)) return null;
  return value.trim();
}

export function safeAuditId(value: unknown): value is string {
  return typeof value === "string" && validId.test(value);
}

export function resourceAddress(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096 || !/^https?:\/\//i.test(value)) return null;
  const url = URL.parse(value);
  if (!url || url.username || url.password) return null;
  url.search = "";
  url.hash = "";
  // Also exclude paths that contain encoded query syntax or whitespace.
  if (url.href.length > maxSampleLength || /%(?:25|3f|23|3d|26|0[0-9a-f]|1[0-9a-f]|7f)/i.test(url.pathname)) return null;
  return url.href;
}

function elementSelector(value: unknown): string | null {
  if (typeof value !== "string" || value.length > maxSampleLength) return null;
  // Keep ordinary CSS selectors. Attribute values and HTML can include submitted data.
  const selector = value.trim();
  return /^[a-z0-9_.#*> :()-]+$/i.test(selector) && !selector.includes("://") ? selector : null;
}

function resourceSamples(details: Record<string, unknown> | undefined): ResourceSample[] {
  const samples: ResourceSample[] = [];
  let remaining = sampledRows;

  function visit(value: unknown, depth: number) {
    if (!remaining || samples.length >= samplesPerFinding || depth > 4) return;
    remaining--;
    const row = record(value);
    if (!row || (row.type !== undefined && row.type !== "table" && row.type !== "opportunity" &&
        row.type !== "list" && row.type !== "list-section" && row.type !== "network-tree" &&
        row.type !== "node")) return;

    const wrappedUrl = record(row.url);
    const source = record(row.source);
    const url = resourceAddress(row.url) ??
      (wrappedUrl?.type === "url" ? resourceAddress(wrappedUrl.value) : null) ??
      (source?.type === "source-location" ? resourceAddress(source.url) : null);
    const node = row.type === "node" ? row : record(row.node);
    const selector = elementSelector(node?.selector);
    const kind = url ? "url" : "element";
    const label = url ?? selector;
    if (label && !samples.some((sample) => sample.kind === kind && sample.label === label)) {
      const sample: ResourceSample = { kind, label };
      for (const field of samplesFields) {
        const number = quantity(row[field]);
        if (number !== null) sample[field] = number;
      }
      samples.push(sample);
    }

    if (row.type === "list-section") visit(row.value, depth + 1);
    if (row.type === "network-tree") visitLongestChain(row.chains, 0);
    const container = row.type === "table" || row.type === "opportunity" || row.type === "list" ? row
      : record(row.subItems)?.type === "subitems" ? record(row.subItems) : null;
    if (Array.isArray(container?.items)) {
      for (const item of container.items) {
        if (!remaining || samples.length >= samplesPerFinding) break;
        visit(item, depth + 1);
      }
    }
  }

  function visitLongestChain(value: unknown, depth: number) {
    const nodes = record(value);
    if (!nodes || depth > 6) return;
    for (const key in nodes) {
      if (!remaining || samples.length >= samplesPerFinding) break;
      if (!Object.hasOwn(nodes, key)) continue;
      remaining--;
      const node = record(nodes[key]);
      if (node?.isLongest !== true) continue;
      if (depth > 0) visit({ url: node.url }, 0);
      visitLongestChain(node.children, depth + 1);
    }
  }

  visit(details, 0);
  return samples;
}

function failedInsightChecks(id: string, details: Record<string, unknown> | undefined) {
  if (id !== "lcp-discovery-insight" && id !== "document-latency-insight") return [];
  const checklist = details?.type === "checklist" ? details
    : details?.type === "list" && Array.isArray(details.items)
      ? details.items.slice(0, 8).map(record).find((entry) => entry?.type === "checklist")
      : undefined;
  const items = record(checklist?.items);
  return insightChecks[id].filter((key) => record(items?.[key])?.value === false);
}

export function compareFindings(a: Finding, b: Finding) {
  if (a.category === "performance" && b.category === "performance") {
    for (const metric of savingMetrics) {
      const difference = (b.evidence.metricSavings?.[metric] ?? 0) - (a.evidence.metricSavings?.[metric] ?? 0);
      if (difference) return difference;
    }

    // Legacy overall time, explicit metric time and byte estimates each have their own priority.
    const legacy = (b.evidence.estimatedSavingsMs ?? 0) - (a.evidence.estimatedSavingsMs ?? 0);
    if (legacy) return legacy;
    const bytes = (b.evidence.estimatedSavingsBytes ?? 0) - (a.evidence.estimatedSavingsBytes ?? 0);
    if (bytes) return bytes;
  }
  return (a.score ?? 1) - (b.score ?? 1) || a.id.localeCompare(b.id, "en");
}

export function normalizeFindings(grouped: Record<string, unknown>, audits: Record<string, unknown>) {
  const findings: Finding[] = [];
  const findingCoverage: Record<Category, FindingCoverage> = {
    performance: "unavailable", accessibility: "unavailable", "best-practices": "unavailable", seo: "unavailable",
  };

  for (const category of categories) {
    const group = record(grouped[category]);
    const refs = group?.auditRefs;
    if (!Array.isArray(refs)) continue;
    const candidates: Finding[] = [];
    const seen = new Set<string>();
    let partial = refs.length > 512 || !checkedScore(group?.score);
    let evaluated = false;

    for (const ref of refs.slice(0, 512)) {
      const item = record(ref);
      const id = item?.id;
      if (!safeAuditId(id) || seen.has(id) || item?.group === "metrics" || scoreMetrics.has(id)) continue;
      seen.add(id);
      const audit = record(audits[id]);
      const mode = audit?.scoreDisplayMode;
      if (mode === "notApplicable" || mode === "manual") continue;
      if (!audit || mode === "error") {
        partial = true;
        continue;
      }
      const score = checkedScore(audit.score) ? audit.score : null;
      const metricSavings: NonNullable<Finding["evidence"]["metricSavings"]> = {};
      const upstreamSavings = record(audit.metricSavings);
      for (const metric of savingMetrics) {
        const estimate = positive(upstreamSavings?.[metric]);
        if (estimate !== null) metricSavings[metric] = estimate;
      }
      const details = record(audit.details);
      const opportunity = details?.type === "opportunity";
      const estimatedSavingsMs = opportunity ? positive(details.overallSavingsMs) : null;
      const estimatedSavingsBytes = opportunity ? positive(details.overallSavingsBytes)
        : id.endsWith("-insight") && record(details?.debugData)?.type === "debugdata"
          ? positive(record(details?.debugData)?.wastedBytes) : null;
      const hasEstimate = Object.keys(metricSavings).length > 0 || estimatedSavingsMs !== null || estimatedSavingsBytes !== null;
      if (score !== null || hasEstimate) evaluated = true;
      else if (mode !== "informative") partial = true;
      if (score === null ? !hasEstimate : score >= 0.9) continue;

      candidates.push({
        id, category, title: auditTitle(audit.title) ?? id, score,
        evidence: {
          displayValue: id === "http-status-code" && typeof audit.displayValue === "string" &&
            /^\d{3}$/.test(audit.displayValue.trim()) ? audit.displayValue.trim() : null,
          estimatedSavingsMs,
          ...(estimatedSavingsBytes !== null ? { estimatedSavingsBytes } : {}),
          ...(Object.keys(metricSavings).length ? { metricSavings } : {}),
        },
      });
    }

    // Reserve room in every category, then extract samples for the retained findings only.
    const retained = candidates.sort(compareFindings).slice(0, findingsPerCategory);
    for (const finding of retained) {
      const details = record(record(audits[finding.id])?.details);
      const samples = resourceSamples(details);
      const failedChecks = failedInsightChecks(finding.id, details);
      if (failedChecks.length) finding.evidence.failedChecks = failedChecks;
      if (samples.length) finding.evidence.samples = samples;
      findings.push(finding);
    }
    if (evaluated) findingCoverage[category] = partial || candidates.length > retained.length ? "partial" : "complete";
  }

  return { findings, findingCoverage };
}

export function isFindingCoverage(value: unknown): boolean {
  const coverage = record(value);
  return coverage !== undefined && Object.keys(coverage).length === categories.length &&
    categories.every((category) => {
      const state = coverage[category];
      return state === "complete" || state === "partial" || state === "unavailable";
    });
}

export function isFindingEvidence(value: unknown): boolean {
  const evidence = record(value);
  if (!evidence || (evidence.displayValue !== null &&
      (typeof evidence.displayValue !== "string" || evidence.displayValue.length > 120)) ||
      (evidence.estimatedSavingsMs !== null && quantity(evidence.estimatedSavingsMs) === null) ||
      (evidence.estimatedSavingsBytes !== undefined && positive(evidence.estimatedSavingsBytes) === null)) return false;

  if (evidence.metricSavings !== undefined) {
    const savings = record(evidence.metricSavings);
    if (!savings || !Object.entries(savings).every(([metric, estimate]) =>
      savingMetrics.some((known) => known === metric) && positive(estimate) !== null)) return false;
  }
  if (evidence.failedChecks !== undefined) {
    const known = Object.values(insightChecks).flat();
    if (!Array.isArray(evidence.failedChecks) || evidence.failedChecks.length > 3 ||
        !evidence.failedChecks.every((check) => known.some((item) => item === check))) return false;
  }
  return evidence.samples === undefined || (Array.isArray(evidence.samples) &&
    evidence.samples.length <= samplesPerFinding && evidence.samples.every((value) => {
      const sample = record(value);
      if (!sample || typeof sample.label !== "string" ||
          !(sample.kind === "url" ? resourceAddress(sample.label) === sample.label :
            sample.kind === "element" && elementSelector(sample.label) === sample.label)) return false;
      return Object.entries(sample).every(([key, field]) => key === "kind" || key === "label" ||
        (samplesFields.some((name) => name === key) && quantity(field) !== null));
    }));
}
