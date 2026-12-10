export const categories = ["performance", "accessibility", "best-practices", "seo"] as const;
export const categoryLabels = {
  performance: "Performance",
  accessibility: "Accessibility",
  "best-practices": "Best practices",
  seo: "SEO",
} satisfies Record<Category, string>;

export type Category = (typeof categories)[number];
export type Device = "mobile" | "desktop";
export type AuditRequest = { url: string; device: Device; fresh?: boolean };

export type Metric = {
  id: string;
  label: string;
  value: number;
  unit: "ms" | "unitless";
};

export const savingMetrics = ["LCP", "FCP", "TBT", "INP"] as const;
export type SavingMetric = (typeof savingMetrics)[number];
export const insightChecks = {
  "lcp-discovery-insight": ["requestDiscoverable", "eagerlyLoaded", "priorityHinted"],
  "document-latency-insight": ["noRedirects", "serverResponseIsFast", "usesCompression"],
} as const;

export type InsightCheck = (typeof insightChecks)[keyof typeof insightChecks][number];
export type FindingCoverage = "complete" | "partial" | "unavailable";

export type ResourceSample = {
  kind: "url" | "element";
  label: string;
  wastedBytes?: number;
  wastedMs?: number;
  cacheLifetimeMs?: number;
  mainThreadTime?: number;
};

export type Finding = {
  id: string;
  category: Category;
  title: string;
  score: number | null;
  evidence: {
    displayValue: string | null;
    estimatedSavingsMs: number | null;
    estimatedSavingsBytes?: number;
    metricSavings?: Partial<Record<SavingMetric, number>>;
    samples?: ResourceSample[];
    failedChecks?: InsightCheck[];
  };
};

export type DocumentOutcome =
  | { state: "passed" | "unsuccessful"; statusCode: number | null }
  | { state: "unverified"; statusCode: null };

export type AuditSnapshot = {
  requestedUrl: string;
  finalUrl: string;
  device: Device;
  lab: {
    provider: "google-pagespeed-insights-v5";
    lighthouseVersion: string;
    runAt: string;
    throttlingMethod: string | null;
    documentOutcome?: DocumentOutcome;
    scores: Record<Category, number | null>;
    metrics: Metric[];
    findings: Finding[];
    findingCoverage?: Record<Category, FindingCoverage>;
  };
};

export const coreWebVitals = {
  lcp: { label: "Main content load (LCP)", providerId: "largest_contentful_paint", unit: "ms", good: 2500, poor: 4000 },
  inp: { label: "Interaction response (INP)", providerId: "interaction_to_next_paint", unit: "ms", good: 200, poor: 500 },
  cls: { label: "Layout shift (CLS)", providerId: "cumulative_layout_shift", unit: "unitless", good: 0.1, poor: 0.25 },
} as const;

export type CruxFormFactor = "PHONE" | "DESKTOP";
export type CruxRating = "good" | "needs-improvement" | "poor";
export type CruxReading<Unit extends "ms" | "unitless" = "ms" | "unitless"> = {
  p75: number;
  unit: Unit;
  rating: CruxRating;
};

export type CruxData = {
  status: "available";
  provider: "chrome-ux-report";
  scope: "url" | "origin";
  address: string;
  formFactor: CruxFormFactor;
  collectionPeriod: { firstDate: string; lastDate: string };
  metrics: {
    [MetricId in keyof typeof coreWebVitals]: CruxReading<(typeof coreWebVitals)[MetricId]["unit"]> | null;
  };
  assessment: "pass" | "fail" | "incomplete";
};

export type FieldData =
  | CruxData
  | { status: "no-data"; formFactor: CruxFormFactor }
  | { status: "unavailable"; reason: "not-configured" | "provider-error" | "rate-limited" | "timeout" };

export type AuditReport = AuditSnapshot & {
  schemaVersion: 1;
  requestId: string;
  cache: "hit" | "miss" | "coalesced";
  field: FieldData;
};

export type AuditFailure = {
  requestId: string;
  error: { code: string; message: string };
};
