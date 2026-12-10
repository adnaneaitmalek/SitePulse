import { expect, test } from "@playwright/test";
import type { AuditReport, AuditRequest, Device } from "../app/lib/audits/contract";

const firstUrl = "https://example.com/";
const secondUrl = "https://example.org/";

function report(url: string, device: Device): AuditReport {
  return {
    schemaVersion: 1,
    requestId: "browser-fixture",
    requestedUrl: url,
    finalUrl: url,
    device,
    cache: "miss",
    lab: {
      provider: "google-pagespeed-insights-v5",
      lighthouseVersion: "13.0.0",
      runAt: "2026-12-08T14:45:00.000Z",
      throttlingMethod: "simulate",
      scores: {
        performance: device === "mobile" ? 0.82 : 0.96,
        accessibility: 0.91,
        "best-practices": null,
        seo: null,
      },
      metrics: [],
      findings: [],
    },
    field: device === "desktop" ? { status: "unavailable", reason: "not-configured" } : {
      status: "available",
      provider: "chrome-ux-report",
      scope: "origin",
      address: new URL(url).origin,
      formFactor: "PHONE",
      collectionPeriod: { firstDate: "2026-11-10", lastDate: "2026-12-07" },
      metrics: {
        lcp: { p75: 2500, unit: "ms", rating: "good" },
        inp: null,
        cls: { p75: 0.12, unit: "unitless", rating: "needs-improvement" },
      },
      assessment: "incomplete",
    },
  };
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/audits", async (route) => {
    const input: AuditRequest = route.request().postDataJSON();
    if (input.url === secondUrl) {
      await route.fulfill({
        status: 422,
        json: { requestId: "browser-fixture", error: { code: "TARGET_UNREACHABLE", message: "This page could not be reached." } },
      });
      return;
    }
    await route.fulfill({ json: report(input.url, input.device) });
  });
  await page.goto("/");
});

test("a failed audit for another URL clears the previous report", async ({ page }) => {
  const url = page.getByRole("textbox", { name: "Webpage address" });
  const submit = page.getByRole("button", { name: "Analyze page" });
  const panel = page.getByRole("region", { name: "Lighthouse lab results" });

  await url.fill(firstUrl);
  await submit.click();
  await expect(panel.getByText("82 / 100", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "New analysis" }).click();
  await url.fill(secondUrl);
  await expect(panel).toHaveCount(0);
  await submit.click();
  await expect(page.getByText("This page could not be reached.")).toBeVisible();
  await expect(panel).toHaveCount(0);

  await page.getByRole("link", { name: "Edit address" }).click();
  await expect(url).toHaveValue(secondUrl);
  await expect(panel).toHaveCount(0);
});

test("switching devices hides the old report until the new audit succeeds", async ({ page }) => {
  const url = page.getByRole("textbox", { name: "Webpage address" });
  const device = page.getByRole("combobox", { name: "Test device" });
  const submit = page.getByRole("button", { name: "Analyze page" });
  const panel = page.getByRole("region", { name: "Lighthouse lab results" });

  await url.fill(firstUrl);
  await submit.click();
  await expect(panel.getByText("82 / 100", { exact: true })).toBeVisible();

  await page.getByRole("link", { name: "New analysis" }).click();
  await url.fill(firstUrl);
  await device.selectOption("desktop");
  await expect(panel).toHaveCount(0);
  await submit.click();
  await expect(panel.getByText("96 / 100", { exact: true })).toBeVisible();
  await expect(panel).toContainText("Desktop");
  await expect(panel.getByText("82 / 100", { exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/report\//);
});

test("field data at phone width shows the scope, date window, units and missing metrics separately", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Analyze page" }).click();
  const lab = page.getByRole("region", { name: "Lighthouse lab results" });
  const field = page.getByRole("region", { name: "Chrome visitor data" });

  await expect(lab.getByText("82 / 100", { exact: true })).toBeVisible();
  await expect(field).toContainText("Whole site · Phone");
  await expect(field).toContainText("2026-11-10 to 2026-12-07");
  await expect(field).toContainText("2,500 ms");
  await expect(field).toContainText("0.12 · Needs improvement");
  await expect(field.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(field).toContainText("there’s no overall assessment");
  await expect(field.getByText("82 / 100", { exact: true })).toHaveCount(0);
});

test("reload and browser history reopen the finished report without another request", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/audits", async (route) => {
    calls += 1;
    await route.fulfill({ json: report(firstUrl, "mobile") });
  });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page).toHaveURL(/\/report\//);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Page report" })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Analyze page" })).toBeEnabled();
  await page.goForward();
  await expect(page.getByRole("heading", { name: "Page report" })).toBeVisible();
  expect(calls).toBe(1);
});

test("leaving and returning while an audit runs keeps the same request", async ({ page }) => {
  let calls = 0;
  let finish!: () => void;
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/api/audits", async (route) => {
    calls += 1;
    await held;
    await route.fulfill({ json: report(firstUrl, "mobile") });
  });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page.getByRole("heading", { name: "Analyzing your page" })).toBeVisible();
  await expect.poll(() => calls).toBe(1);
  await page.goBack();
  await expect(page.getByRole("button", { name: "Analyze page" })).toBeEnabled();
  await page.goForward();
  await expect(page.getByText("Waiting for the Lighthouse audit", { exact: false })).toBeVisible();
  finish();
  await expect(page).toHaveURL(/\/report\//);
  expect(calls).toBe(1);
});

test("refresh during a run requires an explicit retry", async ({ page }) => {
  let calls = 0;
  let finish!: () => void;
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/api/audits", async (route) => {
    calls += 1;
    if (calls === 1) {
      await held;
      await route.abort().catch(() => {});
      return;
    }
    await route.fulfill({ json: report(firstUrl, "mobile") });
  });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect.poll(() => calls).toBe(1);
  await page.reload();
  await expect(page.getByText(/analysis was interrupted/i)).toBeVisible();
  expect(calls).toBe(1);
  finish();
  await page.getByRole("button", { name: "Reconnect" }).click();
  await expect(page).toHaveURL(/\/report\//);
  expect(calls).toBe(2);
});

test("unknown report links explain how to start an analysis", async ({ page }) => {
  await page.goto("/report/00000000-0000-0000-0000-000000000000");
  await expect(page.getByRole("heading", { name: "Report unavailable" })).toBeVisible();
  await page.getByRole("link", { name: "Start a new analysis" }).click();
  await expect(page.getByRole("textbox", { name: "Webpage address" })).toBeVisible();
});

test("keyboard validation returns focus to the address and Enter launches the analysis", async ({ page }) => {
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  const address = page.getByRole("textbox", { name: "Webpage address" });
  await expect(address).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Enter a webpage address to continue.")).toBeVisible();
  await expect(address).toBeFocused();
  await address.fill(firstUrl);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/report\//);
});

test("a temporary failure honors Retry-After without issuing a background retry", async ({ page }) => {
  let calls = 0;
  await page.route("**/api/audits", async (route) => {
    calls += 1;
    await route.fulfill(calls === 1 ? {
      status: 503,
      headers: { "retry-after": "1" },
      json: { requestId: "browser-fixture", error: { code: "AUDIT_UNAVAILABLE", message: "The audit service is temporarily unavailable." } },
    } : { json: report(firstUrl, "mobile") });
  });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page.getByRole("button", { name: "Retry shortly" })).toBeDisabled();
  const retry = page.getByRole("button", { name: "Retry analysis" });
  await expect(retry).toBeEnabled();
  expect(calls).toBe(1);
  await retry.click();
  await expect(page).toHaveURL(/\/report\//);
  expect(calls).toBe(2);
});

test("back to start restores the form and submitting it again joins the same tab request", async ({ page }) => {
  let calls = 0;
  let finish!: () => void;
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/api/audits", async (route) => {
    calls++;
    await held;
    await route.fulfill({ json: report(firstUrl, "desktop") });
  });
  const address = page.getByRole("textbox", { name: "Webpage address" });
  const select = page.getByRole("combobox", { name: "Test device" });
  await expect(address).toHaveAttribute("inputmode", "url");
  await expect(address).toHaveAccessibleDescription(/without passwords, access tokens/);
  await address.fill(firstUrl);
  await select.selectOption("desktop");
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect.poll(() => calls).toBe(1);
  const analysisUrl = page.url();
  await page.getByRole("link", { name: "Back to start" }).click();
  await expect(address).toBeFocused();
  await expect(address).toHaveValue(firstUrl);
  await expect(select).toHaveValue("desktop");
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page).toHaveURL(analysisUrl);
  finish();
  await expect(page).toHaveURL(/\/report\//);
  expect(calls).toBe(1);
});

test("a report with query parameters stays out of session storage and out of visible report context", async ({ page }) => {
  const address = firstUrl + "?private=do-not-display";
  await page.getByRole("textbox", { name: "Webpage address" }).fill(address);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page).toHaveURL(/\/report\//);
  await expect(page.getByText(/query hidden/).first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText("do-not-display");
  expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("sitepulse.audit.")))).toEqual([]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Report unavailable" })).toBeVisible();
});

test("a matching server run waits for Retry-After and disables waiting animation under reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let calls = 0;
  let finish!: () => void;
  const held = new Promise<void>((resolve) => { finish = resolve; });
  await page.route("**/api/audits", async (route) => {
    calls++;
    if (calls === 1) {
      await held;
      await route.fulfill({
        status: 409, headers: { "retry-after": "1" },
        json: { error: { code: "AUDIT_PENDING", message: "A matching audit is still running." } },
      });
      return;
    }
    await route.fulfill({ json: report(firstUrl, "mobile") });
  });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Analyze page" }).click();
  await expect(page.getByRole("heading", { name: "Analyzing your page" })).toBeVisible();
  await expect(page.locator(".waiting-lens i").first()).toHaveCSS("animation-name", "none");
  finish();
  await expect(page.getByRole("button", { name: "Retry shortly" })).toBeDisabled();
  const reconnect = page.getByRole("button", { name: "Reconnect" });
  await expect(reconnect).toBeEnabled();
  expect(calls).toBe(1);
  await reconnect.click();
  await expect(page).toHaveURL(/\/report\//);
  expect(calls).toBe(2);
});

for (const width of [320, 390, 768, 1440]) {
  test(`query analysis warns before submit and cannot reconnect after reload at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const query = "sitepulse-private-value";
    const target = firstUrl + "?key=" + query;
    const requested = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    let calls = 0;
    await page.route("**/api/audits", async (route) => {
      calls++;
      expect(route.request().postDataJSON().url).toBe(target);
      expect(new URL(route.request().url()).search).toBe("");
      requested.resolve();
      await release.promise;
      await route.abort().catch(() => {});
    });
    const address = page.getByRole("textbox", { name: "Webpage address" });
    const submit = page.getByRole("button", { name: "Analyze page" });
    const warning = "This address has query parameters. Reloading discards the analysis and its report.";

    await address.fill("example.com?key=" + query);
    await expect(address).toHaveAccessibleDescription(new RegExp(warning.replaceAll(".", "\\.")));
    await expect(page.getByText(warning, { exact: true })).toBeVisible();
    await address.fill(firstUrl + "#?key=" + query);
    await expect(page.getByText(warning, { exact: true })).toHaveCount(0);
    await address.fill(target);
    await submit.click();
    await requested.promise;
    const analyzingUrl = page.url();
    expect(new URL(analyzingUrl).search).toBe("");
    await expect(page.getByRole("heading", { name: "Analyzing your page" })).toBeVisible();
    await expect(page.getByText(warning)).toBeVisible();
    await expect(page.locator("main")).not.toContainText(query);

    await page.getByRole("link", { name: "Back to start" }).click();
    await expect(address).toHaveValue(target);
    await expect(page.getByText(warning, { exact: true })).toBeVisible();
    expect(page.url()).not.toContain(query);
    await page.goBack();
    await expect(page).toHaveURL(analyzingUrl);
    await expect(page.getByText(warning)).toBeVisible();
    expect(await page.evaluate(() => Object.keys(sessionStorage).filter((key) => key.startsWith("sitepulse.audit.")))).toEqual([]);

    await page.reload();
    release.resolve();
    await expect(page.getByRole("heading", { name: "Report unavailable" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
    expect(calls).toBe(1);
  });

  test(`a query-bearing redirect warns on the report and drops saved intent at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 });
    const query = "redirect-private-value";
    const response = report(firstUrl, "mobile");
    response.finalUrl = firstUrl + "landing?key=" + query;
    const held = Promise.withResolvers<void>();
    let calls = 0;
    await page.route("**/api/audits", async (route) => {
      calls++;
      await held.promise;
      await route.fulfill({ json: response });
    });
    const storedKeys = () => page.evaluate(() =>
      Object.keys(sessionStorage).filter((key) => key.startsWith("sitepulse.audit.")),
    );
    const address = page.getByRole("textbox", { name: "Webpage address" });
    await address.fill(firstUrl);
    await expect(address).toHaveAccessibleDescription(/redirect.*query parameters/i);
    await page.getByRole("button", { name: "Analyze page" }).click();
    await expect(page.getByRole("heading", { name: "Analyzing your page" })).toBeVisible();
    expect(await storedKeys()).toHaveLength(1);
    held.resolve();
    await expect(page).toHaveURL(/\/report\//);
    await expect(page.getByText("An address in this test has query parameters. Reloading discards this report.")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(query);
    expect(new URL(page.url()).search).toBe("");
    expect(await storedKeys()).toEqual([]);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Report unavailable" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Reconnect" })).toHaveCount(0);
    expect(calls).toBe(1);
  });
}
