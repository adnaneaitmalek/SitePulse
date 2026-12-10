import assert from "node:assert/strict";
import { test } from "node:test";
import { categories, type AuditSnapshot, type Finding } from "../app/lib/audits/contract.ts";
import { normalizePageSpeed } from "../app/lib/audits/pagespeed.ts";
import { reportRecommendations } from "../app/lib/audits/recommendations.ts";
import { redisAuditStore } from "../app/lib/audits/store.ts";

const url = "https://example.com/";

function snapshot(
  audits: Record<string, unknown>,
  byCategory: Partial<Record<(typeof categories)[number], string[]>> = { performance: Object.keys(audits) },
  addresses = { requested: url, final: url },
): AuditSnapshot {
  return normalizePageSpeed({
    lighthouseResult: {
      lighthouseVersion: "13.7.0",
      fetchTime: "2026-12-10T20:00:00Z",
      finalUrl: addresses.final,
      categories: Object.fromEntries(Object.entries(byCategory).map(([category, ids]) =>
        [category, { score: 0.95, auditRefs: ids.map((id) => ({ id })) }])),
      audits,
    },
  }, addresses.requested, "mobile");
}

function failed(overrides: Record<string, unknown> = {}) {
  return { title: "Flagged check", score: 0, scoreDisplayMode: "numeric", ...overrides };
}

test("modern and legacy estimates remain distinguishable and comparable metric values drive priority", () => {
  const { lab } = snapshot({
    "legacy-javascript-insight": failed({
      scoreDisplayMode: "metricSavings", metricSavings: { FCP: 900, LCP: 0, CLS: 0.3, INP: -4 },
      details: { type: "table", debugData: { type: "debugdata", wastedBytes: 24_000 } },
    }),
    "image-delivery-insight": failed({ score: null, scoreDisplayMode: "informative", metricSavings: { LCP: 17, FCP: 20 } }),
    "unused-css-rules": failed({ details: { type: "opportunity", overallSavingsMs: 4800, overallSavingsBytes: 300 } }),
    "render-blocking-insight": failed({ metricSavings: { LCP: 40, FCP: 16 } }),
    "render-blocking-resources": failed({ details: { type: "opportunity", overallSavingsMs: 12 } }),
    "diagnostic-insight": failed({ score: null, scoreDisplayMode: "informative", metricSavings: { LCP: 0, FCP: -10 } }),
    "future-insight": failed({ title: "A future diagnostic", metricSavings: { LCP: 42000 } }),
    "color-contrast": failed(),
  }, {
    performance: [
      "legacy-javascript-insight", "image-delivery-insight", "unused-css-rules", "render-blocking-insight",
      "render-blocking-resources", "diagnostic-insight", "future-insight",
    ],
    accessibility: ["color-contrast"],
  });

  assert.deepEqual(lab.findings.find(({ id }) => id === "legacy-javascript-insight")?.evidence,
    { displayValue: null, estimatedSavingsMs: null, estimatedSavingsBytes: 24_000, metricSavings: { FCP: 900 } });

  const report = reportRecommendations(lab);
  assert.equal(report.first?.finding.id, "render-blocking-insight");
  assert.deepEqual(report.groups[0].rows.map(({ finding }) => finding.id), [
    "render-blocking-insight", "image-delivery-insight", "legacy-javascript-insight", "unused-css-rules", "future-insight",
  ]);
  assert.equal(report.groups[0].rows.at(-1)?.action, undefined);
  assert.equal(report.groups[1].rows[0].action?.title, "Increase contrast for flagged text");
});

test("modern list/table, scoped checklist and request chain evidence exclude arbitrary provider strings", () => {
  const { lab } = snapshot({
    "lcp-discovery-insight": failed({
      displayValue: "https://cdn.example.com/?token=sensitive-display",
      details: {
        type: "list",
        items: [
          { type: "checklist", items: {
            priorityHinted: { value: false, label: "sensitive-priority-label" },
            eagerlyLoaded: { value: true },
            requestDiscoverable: { value: "false" },
            surprise: { value: false },
          } },
          { type: "node", selector: "main > img.hero", snippet: "<img src='?token=sensitive-snippet'>" },
        ],
      },
    }),
    "render-blocking-insight": failed({
      details: { type: "table", items: [
        { url: "javascript:alert(1)" },
        { url: "https://alice:secret@cdn.example.com/private" },
        { url: "https://cdn.example.com/compound%3Ftoken%3Dsensitive-path" },
        { url: "https://cdn.example.com/" + "x".repeat(300) },
        { node: { selector: "a[data-value=sensitive-attribute]" } },
        { subItems: { type: "subitems", items: [
          { url: "https://cdn.example.com/main.css?signature=sensitive-query#sensitive-fragment", wastedMs: 52 },
          { url: "https://cdn.example.com/main.css?signature=sensitive-repeat", wastedMs: 2 },
        ] } },
        { url: { type: "url", value: "https://cdn.example.com/main.js?signature=sensitive-query" }, wastedBytes: 200 },
        { source: { type: "source-location", url: "https://cdn.example.com/settings.js?key=sensitive-source" } },
        { url: "https://cdn.example.com/over-limit.js" },
      ] },
    }),
    "network-dependency-tree-insight": failed({
      details: { type: "list", items: [{ type: "list-section", value: {
        type: "network-tree", chains: { root: { url, isLongest: true, children: {
          css: { url: "https://example.com/main.css?key=secret", isLongest: true, children: {
            font: { url: "https://example.com/main.woff2#secret", isLongest: true },
          } },
          irrelevant: { url: "https://example.com/ignored.css" },
        } } },
      } }] },
    }),
    "uncatalogued-audit": failed({ title: "See https://example.com/?token=sensitive-title" }),
  });

  const find = (id: string) => lab.findings.find((finding) => finding.id === id);
  assert.deepEqual(find("lcp-discovery-insight")?.evidence.failedChecks, ["priorityHinted"]);
  assert.deepEqual(find("lcp-discovery-insight")?.evidence.samples, [{ kind: "element", label: "main > img.hero" }]);
  assert.deepEqual(find("render-blocking-insight")?.evidence.samples, [
    { kind: "url", label: "https://cdn.example.com/main.css", wastedMs: 52 },
    { kind: "url", label: "https://cdn.example.com/main.js", wastedBytes: 200 },
    { kind: "url", label: "https://cdn.example.com/settings.js" },
  ]);
  assert.deepEqual(find("network-dependency-tree-insight")?.evidence.samples, [
    { kind: "url", label: "https://example.com/main.css" },
    { kind: "url", label: "https://example.com/main.woff2" },
  ]);
  assert.equal(find("uncatalogued-audit")?.title, "uncatalogued-audit");
  assert.doesNotMatch(JSON.stringify(lab.findings), /sensitive|secret|javascript:|over-limit|alice|ignored.css/);
});

test("check coverage distinguishes healthy, partial, unavailable and truncated findings", () => {
  const audits = {
    "render-blocking-insight": { score: 1 },
    "font-display-insight": { score: null, scoreDisplayMode: "notApplicable" },
    "broken-audit": { score: null, scoreDisplayMode: "error" },
    "heading-order": { score: 1 },
    "manual-audit": { score: null, scoreDisplayMode: "manual" },
    "is-on-https": { score: 1 },
  };
  const partial = snapshot(audits, {
    performance: ["render-blocking-insight", "missing", "font-display-insight", "broken-audit"],
    accessibility: ["heading-order", "manual-audit"],
    "best-practices": ["missing"],
  });
  assert.deepEqual(partial.lab.findingCoverage, {
    performance: "partial", accessibility: "complete", "best-practices": "unavailable", seo: "unavailable",
  });
  assert.deepEqual(partial.lab.findings, []);

  const saturated = snapshot(Object.fromEntries(Array.from({ length: 150 }, (_, index) =>
    ["example-" + index, failed()])));
  assert.equal(saturated.lab.findings.length, 16);
  assert.equal(saturated.lab.findingCoverage?.performance, "partial");
});

test("legacy cached findings keep scoped guidance while unsuccessful documents take precedence", () => {
  const { lab } = snapshot({ "render-blocking-resources": failed() });
  delete lab.findingCoverage;
  delete lab.documentOutcome;
  const old: Finding = {
    id: "render-blocking-resources", title: "Eliminate render-blocking resources", category: "performance", score: 0.2,
    evidence: { displayValue: "Stored display value", estimatedSavingsMs: 130 },
  };
  lab.findings = [old];
  const legacy = reportRecommendations(lab);
  assert.equal(legacy.outcome.state, "unverified");
  assert.equal(legacy.first?.finding.evidence.estimatedSavingsMs, 130);
  assert.equal(legacy.first?.finding.evidence.samples, undefined);
  assert.ok(legacy.first?.action);

  lab.findings.push({
    id: "http-status-code", title: "HTTP status", category: "seo", score: 0,
    evidence: { displayValue: "404", estimatedSavingsMs: null },
  });
  const failure = reportRecommendations(lab);
  assert.deepEqual(failure.outcome, { state: "unsuccessful", statusCode: 404 });
  assert.equal(failure.responseAction?.title, "Restore the page or correct its address");
  assert.equal(failure.first, undefined);
  assert.equal(failure.groups[0].rows[0].action, undefined);
  assert.equal(failure.groups[3].rows.length, 0);
});

test("Redis accepts legacy and bounded modern evidence and rejects unsafe extended values", async () => {
  let stored: string | null = null;
  const redis = redisAuditStore(new URL("https://redis.example.com/"), "unit-test", async (_url, init) => {
    const [command, , value] = JSON.parse(init?.body as string);
    if (command === "SET") {
      stored = value;
      return Response.json({ result: "OK" });
    }
    return Response.json({ result: stored });
  });
  const result = snapshot({
    "render-blocking-insight": failed({ details: { type: "table", items: [{ url: "https://cdn.example.com/file.js?key=private#hash" }] } }),
  });
  await redis.put("test-key", result);
  assert.doesNotMatch(stored ?? "", /private|#hash/);
  assert.deepEqual(await redis.get("test-key"), result);

  const finding = result.lab.findings[0];
  finding.evidence.samples![0].label += "?key=private";
  stored = JSON.stringify(result);
  assert.equal(await redis.get("test-key"), null);

  delete finding.evidence.samples;
  delete result.lab.findingCoverage;
  finding.evidence.displayValue = "Previously stored display value";
  finding.evidence.estimatedSavingsMs = 52;
  stored = JSON.stringify(result);
  assert.deepEqual(await redis.get("test-key"), result);

  stored = JSON.stringify({ ...result, lab: { ...result.lab, findingCoverage: [] } });
  assert.equal(await redis.get("test-key"), null);
});

test("category limits reserve room for supported distinct findings before technical checks", () => {
  const perfTechnical = Array.from({ length: 16 }, (_, index) => "a-technical-perf-" + index);
  const a11yTechnical = Array.from({ length: 16 }, (_, index) => "a-technical-a11y-" + index);
  const audits = {
    ...Object.fromEntries(perfTechnical.map((id) => [id, failed({ metricSavings: { LCP: 90_000 } })])),
    ...Object.fromEntries(a11yTechnical.map((id) => [id, failed()])),
    "unused-javascript": failed({ details: { type: "opportunity", overallSavingsMs: 25 } }),
    "render-blocking-insight": failed(),
    "render-blocking-resources": failed({ details: { type: "opportunity", overallSavingsMs: 92_000 } }),
    "button-name": failed(),
  };
  const { lab } = snapshot(audits, {
    performance: [...perfTechnical, "render-blocking-resources", "unused-javascript", "render-blocking-insight"],
    accessibility: [...a11yTechnical, "button-name"],
  });

  const performance = lab.findings.filter(({ category }) => category === "performance");
  const accessibility = lab.findings.filter(({ category }) => category === "accessibility");
  assert.equal(performance.length, 16);
  assert.equal(accessibility.length, 16);
  assert.deepEqual(performance.slice(0, 2).map(({ id }) => id), ["unused-javascript", "render-blocking-insight"]);
  assert.equal(accessibility[0].id, "button-name");
  assert.ok(!performance.some(({ id }) => id === "render-blocking-resources"));
  assert.equal(reportRecommendations(lab).first?.finding.id, "unused-javascript");
  assert.equal(lab.findingCoverage?.performance, "partial");
  assert.equal(lab.findingCoverage?.accessibility, "partial");

  // Replacing the legacy alias alone does not leave a gap or make coverage partial.
  const exactlyFull = snapshot(audits, { performance: [
    ...perfTechnical.slice(0, 15), "render-blocking-resources", "render-blocking-insight",
  ] }).lab;
  assert.equal(exactlyFull.findings.length, 16);
  assert.equal(exactlyFull.findings[0].id, "render-blocking-insight");
  assert.equal(exactlyFull.findingCoverage?.performance, "complete");
});

test("reflected submitted and redirect query values are withheld from normalized recommendation evidence", () => {
  const { lab } = snapshot({
    "render-blocking-insight": failed({
      title: "A reflected inbound-secret title",
      metricSavings: { LCP: 220 },
      details: { type: "table", items: [
        { url: "https://cdn.example.com/inbound%2Dsecret.js" },
        { url: "https://cdn.example.com/redirect%20phrase.css" },
        { url: "https://cdn.example.com/redirect+phrase-alt.css" },
        { url: "https://cdn.example.com/DOUBLE-TOKEN.js" },
        { url: "https://cdn.example.com/inbound-secret.png", node: { selector: "main > img.hero" } },
        { url: "https://cdn.example.com/public.css", wastedMs: 12 },
      ] },
    }),
    "lcp-discovery-insight": failed({
      details: { type: "list", items: [
        { type: "node", selector: "main > #inbound-secret" },
        { type: "node", selector: "main > #second-value" },
        { type: "node", selector: "main > .logo" },
      ] },
    }),
    "uncatalogued-audit": failed({ title: "Finding containing redirect+phrase" }),
    "second-value": failed(),
  }, undefined, {
    requested: url + "?key=inbound-secret&key=second-value&encoded=double%252Dtoken",
    final: url + "destination?new=redirect+phrase",
  });

  const blocking = lab.findings.find(({ id }) => id === "render-blocking-insight");
  assert.equal(blocking?.title, "render-blocking-insight");
  assert.deepEqual(blocking?.evidence.metricSavings, { LCP: 220 });
  assert.deepEqual(blocking?.evidence.samples, [
    { kind: "element", label: "main > img.hero" },
    { kind: "url", label: "https://cdn.example.com/public.css", wastedMs: 12 },
  ]);
  assert.deepEqual(lab.findings.find(({ id }) => id === "lcp-discovery-insight")?.evidence.samples, [
    { kind: "element", label: "main > .logo" },
  ]);
  assert.equal(lab.findings.find(({ id }) => id === "uncatalogued-audit")?.title, "uncatalogued-audit");
  assert.equal(lab.findingCoverage?.performance, "partial");
  assert.doesNotMatch(JSON.stringify(lab.findings), /inbound(?:-|%2d)secret|redirect(?:[+ ]|%20)phrase|double-token|second-value/i);
});

test("ambiguous query encoding withholds provider labels while keeping curated findings and numeric evidence", () => {
  const { lab } = snapshot({
    "render-blocking-insight": failed({
      title: "Provider title",
      metricSavings: { LCP: 220 },
      details: { type: "table", items: [{ url: "https://cdn.example.com/site.css" }] },
    }),
  }, undefined, { requested: url + "?key=%E0%A4", final: url });
  assert.equal(lab.findings[0].title, "render-blocking-insight");
  assert.equal(lab.findings[0].evidence.samples, undefined);
  assert.deepEqual(lab.findings[0].evidence.metricSavings, { LCP: 220 });
  assert.equal(reportRecommendations(lab).first?.action?.title, "Move non-critical files out of the render path");
});
