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

export type Finding = {
  id: string;
  category: Category;
  title: string;
  score: number | null;
  evidence: {
    displayValue: string | null;
    estimatedSavingsMs: number | null;
  };
};

export type AuditSnapshot = {
  requestedUrl: string;
  finalUrl: string;
  device: Device;
  lab: {
    provider: "google-pagespeed-insights-v5";
    lighthouseVersion: string;
    runAt: string;
    throttlingMethod: string | null;
    scores: Record<Category, number | null>;
    metrics: Metric[];
    findings: Finding[];
  };
};

export type AuditReport = AuditSnapshot & {
  schemaVersion: 1;
  requestId: string;
  cache: "hit" | "miss" | "coalesced";
  field: { status: "unavailable"; reason: "not-integrated" };
};

export type AuditFailure = {
  requestId: string;
  error: { code: string; message: string };
};
