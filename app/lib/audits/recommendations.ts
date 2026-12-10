import { categories, type AuditSnapshot, type Finding, type SavingMetric } from "./contract.ts";
import { readDocumentOutcome } from "./document-outcome.ts";
import { auditTitle, compareFindings, safeAuditId } from "./finding-evidence.ts";
import { guidance, httpGuidance } from "./recommendation-guide.ts";

export const savingsLabels = {
  LCP: "Main content load (LCP)",
  FCP: "First content load (FCP)",
  TBT: "Total blocking time (TBT)",
  INP: "Interaction response (INP)",
} satisfies Record<SavingMetric, string>;

export function reportRecommendations(lab: AuditSnapshot["lab"]) {
  const outcome = readDocumentOutcome(lab);
  const unsuccessful = outcome.state === "unsuccessful";
  const groups = categories.map((category) => {
    const findings = lab.findings
      .filter((finding) => finding.category === category && safeAuditId(finding.id) && finding.id !== "http-status-code")
      .sort(compareFindings);
    const modernGuides = new Set(findings.filter(({ id }) => id.endsWith("-insight")).map(({ id }) => guidance.get(id)));
    const rows = findings.flatMap((finding) => {
      const guide = guidance.get(finding.id);
      if (guide && modernGuides.has(guide) && !finding.id.endsWith("-insight")) return [];
      const action = !unsuccessful && guide?.category === category ? guide : undefined;
      return [{ finding, action, title: action?.title ?? auditTitle(finding.title) ?? finding.id }];
    });
    // Keep technical checks visible while placing actionable rows first in each category.
    rows.sort((a, b) => Number(Boolean(b.action)) - Number(Boolean(a.action)));
    return { category, rows, coverage: lab.findingCoverage?.[category] };
  });

  const first = groups.flatMap(({ rows }) => rows).find(({ action }) => action);
  const responseAction = unsuccessful ? documentAction(outcome.statusCode) : undefined;
  return { outcome, groups, first, responseAction };
}

function documentAction(code: number | null) {
  if (code === 404 || code === 410) {
    return {
      title: "Restore the page or correct its address",
      steps: [
        "Open the intended public URL and confirm that the path and any redirect are correct.",
        "If the page moved, redirect the old address to the correct destination. If it should still exist, restore the route and verify that it returns the intended content.",
      ],
      source: httpGuidance,
    };
  }
  return {
    title: "Verify the page response before optimizing",
    steps: [
      "Open the audited address in a signed-out browser and inspect the main document in DevTools Network.",
      code !== null && code >= 500
        ? "Check server logs for the response and resolve the underlying error. Confirm that the public address serves the intended content before auditing again."
        : "Check the final address, access rules and redirects. Confirm that the public route serves the intended content before auditing again.",
    ],
    source: httpGuidance,
  };
}

export type ReportRecommendations = ReturnType<typeof reportRecommendations>;
export type RecommendationRow = ReportRecommendations["groups"][number]["rows"][number];

export function hasSavings(evidence: Finding["evidence"]) {
  return Boolean(evidence.estimatedSavingsMs || evidence.estimatedSavingsBytes ||
    Object.values(evidence.metricSavings ?? {}).some((value) => value > 0));
}
