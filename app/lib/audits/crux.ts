import { createHash } from "node:crypto";
import {
  coreWebVitals,
  type CruxData,
  type CruxFormFactor,
  type CruxReading,
  type Device,
  type FieldData,
} from "./contract.ts";
import { readJson, record } from "./json.ts";
import type { CruxCache } from "./store.ts";

const endpoint = "https://chromeuxreport.googleapis.com/v1/records:queryRecord";
const metricNames = Object.values(coreWebVitals).map((metric) => metric.providerId);
const dayMs = 86_400_000;

type Scope = CruxData["scope"];

function dateString(value: unknown): string | null {
  const date = record(value);
  const year = date?.year;
  const month = date?.month;
  const day = date?.day;
  if (typeof year !== "number" || typeof month !== "number" || typeof day !== "number" ||
      !Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day) ||
      year < 2000 || year > 9999 || month < 1 || month > 12 || day < 1 || day > 31) return null;

  const iso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const timestamp = Date.parse(iso);
  return Number.isFinite(timestamp) && new Date(timestamp).toISOString().startsWith(iso) ? iso : null;
}

function reading<Unit extends CruxReading["unit"]>(
  metrics: Record<string, unknown>,
  definition: { providerId: string; unit: Unit; good: number; poor: number },
): CruxReading<Unit> | null {
  const metric = record(metrics[definition.providerId]);
  const raw = record(metric?.percentiles)?.p75;
  if (raw == null) return null;

  const p75 = definition.unit === "unitless"
    ? typeof raw === "string" && /^\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN
    : typeof raw === "number" && Number.isSafeInteger(raw) ? raw : NaN;
  if (!Number.isFinite(p75) || p75 < 0) throw new Error("Invalid CrUX measurement");

  const rating = p75 <= definition.good ? "good" : p75 <= definition.poor ? "needs-improvement" : "poor";
  return { p75, unit: definition.unit, rating };
}

export function normalizeCrux(
  payload: unknown,
  scope: Scope,
  address: string,
  formFactor: CruxFormFactor,
): CruxData {
  const result = record(payload);
  const observation = record(result?.record);
  const key = record(observation?.key);
  const matched = key?.[scope];
  const normalization = record(result?.urlNormalizationDetails);
  const matchedPage = typeof matched === "string" ? URL.parse(matched) : null;
  const sameNormalizedPage = scope === "url" && matchedPage?.origin === new URL(address).origin &&
    !matchedPage.username && !matchedPage.password && !matchedPage.search && !matchedPage.hash &&
    normalization?.originalUrl === address && normalization?.normalizedUrl === matched;
  const otherScope = scope === "url" ? "origin" : "url";

  if (key?.formFactor !== formFactor || key?.[otherScope] !== undefined ||
      typeof matched !== "string" || (matched !== address && !sameNormalizedPage)) {
    throw new Error("CrUX record scope or device mismatch");
  }

  const period = record(observation?.collectionPeriod);
  const firstDate = dateString(period?.firstDate);
  const lastDate = dateString(period?.lastDate);
  if (!firstDate || !lastDate || Date.parse(lastDate) - Date.parse(firstDate) !== 27 * dayMs) {
    throw new Error("Invalid CrUX collection window");
  }

  const rawMetrics = record(observation?.metrics);
  if (!rawMetrics) throw new Error("Missing CrUX metrics");
  const metrics = {
    lcp: reading(rawMetrics, coreWebVitals.lcp),
    inp: reading(rawMetrics, coreWebVitals.inp),
    cls: reading(rawMetrics, coreWebVitals.cls),
  };
  const values = Object.values(metrics);
  const assessment = values.some((value) => value === null) ? "incomplete" :
    values.every((value) => value?.rating === "good") ? "pass" : "fail";

  return {
    status: "available",
    provider: "chrome-ux-report",
    scope,
    address: matched,
    formFactor,
    collectionPeriod: { firstDate, lastDate },
    metrics,
    assessment,
  };
}

class CruxQuotaExceeded extends Error {}

export function createCruxLookup(apiKey: string, cache: CruxCache, fetcher = fetch) {
  async function query(scope: Scope, address: string, formFactor: CruxFormFactor, deadline: AbortSignal) {
    const key = `sitepulse:crux:v1:${scope}:${formFactor}:${createHash("sha256").update(address).digest("hex")}`;
    const cached = await cache.readCrux(key, deadline);
    if (cached === null) return null;
    if (cached !== undefined) {
      try {
        return normalizeCrux(cached, scope, address, formFactor);
      } catch {
        // Ignore stale or malformed entries and verify a new result with the provider.
      }
    }

    if (await cache.consume("sitepulse:crux:v1:quota", 100, 60, deadline)) {
      throw new CruxQuotaExceeded();
    }
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({ [scope]: address, formFactor, metrics: metricNames }),
      cache: "no-store",
      redirect: "error",
      signal: deadline,
    });
    if (response.status === 429) {
      void response.body?.cancel().catch(() => {});
      throw new CruxQuotaExceeded();
    }
    const payload = await readJson(response, 48 * 1024);
    const errorStatus = record(record(payload)?.error)?.status;
    if (response.status === 404 && errorStatus === "NOT_FOUND") {
      await cache.writeCrux(key, null, 3600, deadline).catch(() => {});
      return null;
    }
    if (errorStatus === "RESOURCE_EXHAUSTED") throw new CruxQuotaExceeded();
    if (!response.ok) throw new Error("CrUX request failed");

    const result = normalizeCrux(payload, scope, address, formFactor);
    await cache.writeCrux(key, payload, 86_400, deadline).catch(() => {});
    return result;
  }

  return async function lookup(finalUrl: string, device: Device, deadline = AbortSignal.timeout(6000)): Promise<FieldData> {
    const formFactor = device === "mobile" ? "PHONE" : "DESKTOP";
    try {
      const page = new URL(finalUrl);
      page.search = "";
      page.hash = "";
      const result = await query("url", page.href, formFactor, deadline) ??
        await query("origin", page.origin, formFactor, deadline);
      return result ?? { status: "no-data", formFactor };
    } catch (error) {
      return {
        status: "unavailable",
        reason: deadline.aborted ? "timeout" : error instanceof CruxQuotaExceeded ? "rate-limited" : "provider-error",
      };
    }
  };
}
