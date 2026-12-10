import type { AuditSnapshot, DocumentOutcome } from "./contract.ts";
import { record } from "./json.ts";

const unverified: DocumentOutcome = { state: "unverified", statusCode: null };

function statusCode(value: unknown) {
  const code = typeof value === "string" && /^\d{3}$/.test(value.trim()) ? Number(value) : value;
  return typeof code === "number" && Number.isInteger(code) && code >= 200 && code <= 599
    ? code : null;
}

function documentUrl(value: unknown) {
  const url = typeof value === "string" ? URL.parse(value) : null;
  if (!url) return null;
  url.hash = "";
  return url.href;
}

export function normalizeDocumentOutcome(
  audits: Record<string, unknown>,
  mainDocumentUrl: unknown,
): DocumentOutcome {
  const audit = record(audits["http-status-code"]);
  const binary = audit?.scoreDisplayMode === "binary";
  if (binary && audit.score === 0) {
    // The SEO audit prints the main resource's exact 4xx/5xx status on a failure.
    const code = statusCode(audit.displayValue);
    return { state: "unsuccessful", statusCode: code !== null && code >= 400 ? code : null };
  }

  const rows = record(record(audits["network-requests"])?.details)?.items;
  const mainUrl = documentUrl(mainDocumentUrl);
  if (mainUrl && Array.isArray(rows)) {
    const main = rows.findLast((value) => {
      const row = record(value);
      return row?.resourceType === "Document" && row.experimentalFromMainFrame === true &&
        documentUrl(row.url) === mainUrl;
    });
    const code = statusCode(record(main)?.statusCode);
    if (code !== null) return { state: code >= 300 ? "unsuccessful" : "passed", statusCode: code };
  }

  // A passing SEO audit rules out a reported 4xx/5xx. It supplies no exact HTTP status.
  return binary && audit.score === 1 ? { state: "passed", statusCode: null } : unverified;
}

export function readDocumentOutcome(lab: AuditSnapshot["lab"]): DocumentOutcome {
  if (lab.documentOutcome) return lab.documentOutcome;
  // Older snapshots sometimes retained this failed SEO audit as a finding.
  const finding = lab.findings.find(({ id, score }) => id === "http-status-code" && score === 0);
  return finding ? normalizeDocumentOutcome({
    "http-status-code": { score: 0, scoreDisplayMode: "binary", displayValue: finding.evidence.displayValue },
  }, undefined) : unverified;
}

export function isDocumentOutcome(value: unknown): value is DocumentOutcome {
  const outcome = record(value);
  if (!outcome) return false;
  const code = outcome.statusCode;
  if (outcome.state === "unverified") return code === null;
  if (code === null) return outcome.state === "passed" || outcome.state === "unsuccessful";
  if (typeof code !== "number" || statusCode(code) === null) return false;
  return outcome.state === (code < 300 ? "passed" : "unsuccessful");
}
