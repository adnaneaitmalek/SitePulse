import { categories, type AuditSnapshot, type Category, type Device, type Finding, type Metric } from "./contract.ts";
import { AuditError } from "./errors.ts";
import { normalizeDocumentOutcome } from "./document-outcome.ts";
import { readJson, record } from "./json.ts";

const providerUrl = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";
const metricDefinitions = [
  ["largest-contentful-paint", "Main content load", "ms"],
  ["cumulative-layout-shift", "Layout shift", "unitless"],
  ["first-contentful-paint", "First content load", "ms"],
  ["total-blocking-time", "Total blocking time", "ms"],
  ["speed-index", "Speed Index", "ms"],
] as const;
const providerQuotaReasons = ["quotaExceeded", "dailyLimitExceeded", "rateLimitExceeded", "userRateLimitExceeded"];
const documentErrors = ["ERRORED_DOCUMENT_REQUEST", "FAILED_DOCUMENT_REQUEST", "DNS_FAILURE", "NO_FCP"];

function score(value: unknown): number | null {
  return typeof value === "number" && value >= 0 && value <= 1 ? value : null;
}

function quantity(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function shortText(value: unknown, limit: number): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, limit) : null;
}

function auditFindings(
  grouped: Record<string, unknown>,
  audits: Record<string, unknown>,
): Finding[] {
  const findings: Finding[] = [];
  for (const category of categories) {
    const refs = record(grouped[category])?.auditRefs;
    if (!Array.isArray(refs)) continue;

    const seen = new Set<string>();
    for (const ref of refs) {
      const id = record(ref)?.id;
      if (typeof id !== "string" || !/^[a-z0-9-]{1,90}$/.test(id) || seen.has(id)) continue;
      seen.add(id);
      const audit = record(audits[id]);
      const value = score(audit?.score);
      const mode = audit?.scoreDisplayMode;
      const title = shortText(audit?.title, 180);
      if (!title || value === null || value >= 0.9 || mode === "notApplicable" || mode === "manual" || mode === "error") continue;
      findings.push({
        id,
        title,
        category,
        score: value,
        evidence: {
          displayValue: shortText(audit?.displayValue, 120),
          estimatedSavingsMs: quantity(record(audit?.details)?.overallSavingsMs),
        },
      });
    }
  }
  return findings.sort((a, b) => {
    const group = categories.indexOf(a.category) - categories.indexOf(b.category);
    const savings = (b.evidence.estimatedSavingsMs ?? 0) - (a.evidence.estimatedSavingsMs ?? 0);
    return group || savings || (a.score ?? 1) - (b.score ?? 1);
  }).slice(0, 80);
}

export function normalizePageSpeed(payload: unknown, requestedUrl: string, device: Device): AuditSnapshot {
  const lighthouse = record(record(payload)?.lighthouseResult);
  if (!lighthouse) throw new AuditError("PROVIDER_BAD_RESPONSE");

  const runtimeError = record(lighthouse.runtimeError)?.code;
  if (typeof runtimeError === "string" && runtimeError !== "NO_ERROR") {
    throw new AuditError(documentErrors.includes(runtimeError) ? "TARGET_UNREACHABLE" : "PROVIDER_BAD_RESPONSE");
  }

  const settings = record(lighthouse.configSettings);
  const formFactor = settings?.formFactor ?? settings?.emulatedFormFactor;
  if (formFactor !== undefined && formFactor !== device) throw new AuditError("PROVIDER_BAD_RESPONSE");

  const finalUrl = lighthouse.finalDisplayedUrl ?? lighthouse.finalUrl;
  const version = shortText(lighthouse.lighthouseVersion, 40);
  const runTime = typeof lighthouse.fetchTime === "string" ? Date.parse(lighthouse.fetchTime) : NaN;
  const grouped = record(lighthouse.categories) ?? {};
  const scores = {} as Record<Category, number | null>;
  for (const category of categories) scores[category] = score(record(grouped[category])?.score);

  if (typeof finalUrl !== "string" || !version || !Number.isFinite(runTime) ||
      categories.every((category) => scores[category] === null)) {
    throw new AuditError("PROVIDER_BAD_RESPONSE");
  }

  const audits = record(lighthouse.audits) ?? {};
  const metrics: Metric[] = [];
  for (const [id, label, unit] of metricDefinitions) {
    const audit = record(audits[id]);
    const value = quantity(audit?.numericValue);
    if (value !== null && audit?.numericUnit === (unit === "ms" ? "millisecond" : "unitless")) {
      metrics.push({ id, label, unit, value });
    }
  }

  return {
    requestedUrl,
    finalUrl,
    device,
    lab: {
      provider: "google-pagespeed-insights-v5",
      lighthouseVersion: version,
      runAt: new Date(runTime).toISOString(),
      throttlingMethod: shortText(settings?.throttlingMethod, 40),
      documentOutcome: normalizeDocumentOutcome(audits, lighthouse.mainDocumentUrl ?? lighthouse.finalUrl),
      scores,
      metrics,
      findings: auditFindings(grouped, audits),
    },
  };
}

function retryDelay(value: string | null): number | undefined {
  if (!value) return;
  const seconds = /^\d+$/.test(value) ? Number(value) : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  return Number.isSafeInteger(seconds) && seconds > 0 ? seconds : undefined;
}

async function providerError(response: Response): Promise<AuditError> {
  const retryAfter = retryDelay(response.headers.get("retry-after"));
  if (response.status === 429) {
    void response.body?.cancel().catch(() => {});
    return new AuditError("PROVIDER_QUOTA", retryAfter);
  }

  const payload = await readJson(response, 16_384).catch(() => undefined);
  const error = record(record(payload)?.error);
  const reasons = Array.isArray(error?.errors) ? error.errors.map((item) => record(item)?.reason) : [];
  if (error?.status === "RESOURCE_EXHAUSTED" || reasons.some((reason) =>
    typeof reason === "string" && providerQuotaReasons.includes(reason)
  )) return new AuditError("PROVIDER_QUOTA", retryAfter);

  if ([400, 404, 500].includes(response.status) && reasons.includes("lighthouseError")) {
    return new AuditError("TARGET_UNREACHABLE");
  }
  if (response.status === 401 || response.status === 403 || response.status === 503) {
    return new AuditError("AUDIT_UNAVAILABLE", retryAfter);
  }
  return new AuditError("PROVIDER_BAD_RESPONSE");
}

export async function runPageSpeed(
  url: string,
  device: Device,
  apiKey: string,
  fetcher = fetch,
  deadline = AbortSignal.timeout(65_000),
): Promise<AuditSnapshot> {
  const endpoint = new URL(providerUrl);
  endpoint.searchParams.set("url", url);
  endpoint.searchParams.set("strategy", device.toUpperCase());
  for (const category of categories) {
    endpoint.searchParams.append("category", category.toUpperCase().replace("-", "_"));
  }

  try {
    const response = await fetcher(endpoint, {
      headers: { "x-goog-api-key": apiKey },
      signal: deadline,
      redirect: "error",
      cache: "no-store",
    });
    if (!response.ok) throw await providerError(response);
    return normalizePageSpeed(await readJson(response, 12 * 1024 * 1024), url, device);
  } catch (error) {
    if (deadline.aborted) throw new AuditError("PROVIDER_TIMEOUT");
    if (error instanceof AuditError) throw error;
    throw new AuditError("PROVIDER_BAD_RESPONSE");
  }
}
