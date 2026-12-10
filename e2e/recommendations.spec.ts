import { expect, test, type Page } from "@playwright/test";
import type { AuditReport, AuditRequest } from "../app/lib/audits/contract";
import { normalizePageSpeed } from "../app/lib/audits/pagespeed";

const url = "https://example.com/";
const privateResource = "resource-secret-not-for-the-report";
const resource = "https://assets.example.com/css/" + "long-section-".repeat(9) + "main.css";

function result(input: AuditRequest, state: "findings" | "healthy" | "incomplete" | "http-error" | "legacy"): AuditReport {
  const clean = state === "healthy" || state === "incomplete";
  const performance = clean || state === "http-error" ? 1 : 0.52;
  const audits = {
    "render-blocking-insight": {
      title: "Render-blocking requests", score: clean ? 1 : 0, scoreDisplayMode: "metricSavings",
      metricSavings: { LCP: clean ? 0 : 1250, FCP: clean ? 0 : 850 },
      details: { type: "table", items: [{ url: resource + "?token=" + privateResource + "#private-fragment", wastedMs: 450 }] },
    },
    "lcp-discovery-insight": {
      title: "LCP request discovery", score: clean ? 1 : 0, scoreDisplayMode: "numeric",
      details: { type: "list", items: [
        { type: "checklist", items: { eagerlyLoaded: { value: false, label: "Private provider label" } } },
        { type: "node", selector: "main > img.hero" },
      ] },
    },
    "custom-audit": {
      title: "Future diagnostic", score: clean ? 1 : 0, scoreDisplayMode: "binary",
      details: { type: "table", items: [{ url: "javascript:alert(1)" }] },
    },
    "http-status-code": { score: state === "http-error" ? 0 : 1, scoreDisplayMode: "binary", displayValue: "404" },
    "color-contrast": { title: "Color contrast", score: 1, scoreDisplayMode: "binary" },
    "is-on-https": { title: "Secure connection", score: 1, scoreDisplayMode: "binary" },
  };
  const allPerformance = ["render-blocking-insight", "lcp-discovery-insight", "custom-audit"];
  const performanceChecks = state === "incomplete" ? ["render-blocking-insight", "missing-audit"] : allPerformance;
  const snapshot = normalizePageSpeed({
    lighthouseResult: {
      lighthouseVersion: "13.7.0",
      fetchTime: "2026-12-10T20:00:00Z",
      finalUrl: input.url,
      categories: {
        performance: { score: performance, auditRefs: performanceChecks.map((id) => ({ id })) },
        accessibility: { score: state === "incomplete" ? null : 1,
          auditRefs: [{ id: state === "incomplete" ? "absent-audit" : "color-contrast" }] },
        "best-practices": { score: 1, auditRefs: [{ id: "is-on-https" }] },
        seo: { score: 1, auditRefs: [{ id: "http-status-code" }] },
      },
      audits,
    },
  }, input.url, input.device);
  if (state === "legacy") {
    delete snapshot.lab.findingCoverage;
    delete snapshot.lab.documentOutcome;
    snapshot.lab.lighthouseVersion = "12.8.0";
    snapshot.lab.findings = [{
      id: "render-blocking-resources",
      category: "performance",
      title: "Eliminate render-blocking resources",
      score: 0.2,
      evidence: { displayValue: "Previously saved provider summary", estimatedSavingsMs: 350 },
    }];
  }
  return { ...snapshot, schemaVersion: 1, requestId: "recommendations-fixture", cache: "hit",
    field: { status: "no-data", formFactor: "PHONE" } };
}

async function openReport(page: Page, state: Parameters<typeof result>[1]) {
  let requests = 0;
  await page.route("**/api/audits", async (route) => {
    requests++;
    await route.fulfill({ json: result(route.request().postDataJSON(), state) });
  });
  await page.goto("/");
  await page.getByRole("textbox", { name: "Webpage address" }).fill(url);
  await page.getByRole("button", { name: "Analyze page" }).click();
  const recommendations = page.getByRole("region", { name: "Recommendations", exact: true });
  await expect(recommendations).toBeVisible();
  return { recommendations, requests: () => requests };
}

for (const width of [320, 390, 768, 1440]) {
  test("evidence, keyboard, URL privacy, reload and history at " + width + "px", async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
    const { recommendations, requests } = await openReport(page, "findings");
    const link = page.getByRole("link", { name: "Review findings" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#audit-recommendations$/);
    await expect(recommendations).toBeFocused();
    const reportUrl = page.url();
    const timeOrigin = await page.evaluate(() => performance.timeOrigin);

    const row = recommendations.locator("details").filter({ hasText: "Move non-critical files out of the render path" });
    const summary = row.locator("summary");
    await summary.focus();
    await page.keyboard.press("Space");
    await expect(row).toHaveAttribute("open", "");
    await expect(row.getByRole("heading", { name: "How to address it" })).toBeVisible();
    await expect(row.getByRole("link", { name: /Official guidance/ })).toHaveAttribute(
      "href", "https://developer.chrome.com/docs/performance/insights/render-blocking",
    );
    await expect(row.getByText("1.3 s estimated")).toBeVisible();
    await expect(row.getByText(resource, { exact: true })).toBeVisible();
    await expect(row.getByRole("link", { name: resource })).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(privateResource);
    expect(await page.evaluate(() => JSON.stringify(sessionStorage))).not.toContain(privateResource);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.keyboard.press("Enter");
    await expect(row).not.toHaveAttribute("open");

    const image = recommendations.locator("details").filter({ hasText: "Let the browser discover the main image earlier" });
    await image.locator("summary").click();
    await expect(image).toContainText("Main image was not loaded eagerly");
    await expect(image).not.toContainText("priority");
    await expect(image.getByText("main > img.hero", { exact: true })).toBeVisible();

    const unknown = recommendations.locator("details").filter({ hasText: "Future diagnostic" });
    await unknown.locator("summary").click();
    await expect(unknown).toContainText("custom-audit");
    await expect(unknown.getByRole("heading", { name: "How to address it" })).toHaveCount(0);

    await page.getByRole("link", { name: "New analysis" }).click();
    await expect(page).toHaveURL("/");
    await expect(page.getByRole("button", { name: "Analyze page" })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(reportUrl);
    await expect(recommendations).toBeFocused();
    await page.goForward();
    await expect(page.getByRole("button", { name: "Analyze page" })).toBeVisible();
    await page.goBack();
    await expect(recommendations).toBeFocused();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(timeOrigin);
    await page.reload();
    await expect(recommendations).toBeFocused();
    await expect(row).not.toHaveAttribute("open");
    expect(requests()).toBe(1);
    expect(errors).toEqual([]);
  });
}

test("clearly differentiates no findings, partial checks and unavailable evidence", async ({ page }) => {
  await openReport(page, "healthy");
  const section = page.getByRole("region", { name: "Recommendations" });
  await expect(section.getByText("No findings in the completed automated checks.")).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Review findings" })).toHaveCount(0);
});

test("uses separate status text for partial and missing checks even with a high score", async ({ page }) => {
  const { recommendations } = await openReport(page, "incomplete");
  await expect(recommendations.getByRole("region", { name: "Performance" }))
    .toContainText("No findings in the available checks. Some checks are missing.");
  await expect(recommendations.getByRole("region", { name: "Accessibility" }))
    .toContainText("Finding coverage is unavailable for this category.");
});

test("unsuccessful document response takes precedence over lab scores and findings", async ({ page }) => {
  const { recommendations } = await openReport(page, "http-error");
  await expect(page.getByRole("region", { name: "Document outcome" })).toContainText("HTTP 404");
  await expect(page.getByRole("heading", { name: "Restore the page or correct its address" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Review findings" })).toHaveCount(0);
  const row = recommendations.locator("details").filter({ hasText: "Render-blocking requests" });
  await row.locator("summary").click();
  await expect(row).toContainText("Confirm the intended page loads");
  await expect(row.getByRole("heading", { name: "How to address it" })).toHaveCount(0);
  await expect(row).not.toContainText("estimated");
});

test("a legacy saved report retains its estimate and explains unavailable evidence", async ({ page }) => {
  const { recommendations } = await openReport(page, "legacy");
  await expect(page.getByRole("region", { name: "Document outcome" })).toContainText("Document HTTP status unavailable");
  await expect(page.getByText("First lab finding", { exact: false })).toBeVisible();
  const row = recommendations.locator("details").filter({ hasText: /Move non-critical files/ });
  await row.locator("summary").click();
  await expect(row).toContainText("Overall time (legacy estimate)");
  await expect(row).toContainText("No resource examples are available in this report.");
});

test("a query-bearing redirect keeps safe evidence and the supported lead in a saturated report", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const secret = "private-redirect-token";
  const technical = Array.from({ length: 16 }, (_, index) => "new-performance-audit-" + index);
  const safeResource = "https://assets.example.com/public.js";
  let evidence = "";
  await page.route("**/api/audits", async (route) => {
    const input: AuditRequest = route.request().postDataJSON();
    const snapshot = normalizePageSpeed({
      lighthouseResult: {
        lighthouseVersion: "13.7.0",
        fetchTime: "2026-12-10T20:00:00Z",
        finalDisplayedUrl: url + "destination?token=" + secret,
        categories: {
          performance: { score: 0.52, auditRefs: [...technical, "unused-javascript"].map((id) => ({ id })) },
        },
        audits: {
          ...Object.fromEntries(technical.map((id) => [id, {
            title: "Technical result " + secret, score: 0, scoreDisplayMode: "metricSavings",
            metricSavings: { LCP: 90_000 },
          }])),
          "unused-javascript": {
            title: "Reduce unused JavaScript", score: 0, scoreDisplayMode: "numeric",
            details: { type: "opportunity", overallSavingsMs: 100, items: [
              { url: "https://assets.example.com/private%2Dredirect%2Dtoken.js" },
              { node: { selector: "main > #" + secret } },
              { url: safeResource, wastedBytes: 200 },
            ] },
          },
        },
      },
    }, input.url, input.device);
    evidence = JSON.stringify(snapshot.lab.findings);
    await route.fulfill({ json: { ...result(input, "findings"), ...snapshot, cache: "miss" } });
  });

  await page.goto("/");
  await page.getByRole("textbox", { name: "Webpage address" }).fill(url);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page.getByRole("heading", { name: "Ship less JavaScript on this page", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Review findings" }).click();
  const findings = page.getByRole("region", { name: "Recommendations", exact: true });
  const performance = findings.getByRole("region", { name: "Performance", exact: true });
  await expect(performance).toContainText("Coverage is incomplete");
  const lead = performance.locator("summary").first();
  await expect(lead).toContainText("Ship less JavaScript on this page");
  await lead.click();
  await expect(performance.getByText(safeResource, { exact: true })).toBeVisible();
  await expect(page.locator("body")).not.toContainText(secret);
  expect(evidence).not.toMatch(/private(?:%2d|-)redirect(?:%2d|-)token/i);
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("sitepulse.audit.")))).toEqual([]);
});
