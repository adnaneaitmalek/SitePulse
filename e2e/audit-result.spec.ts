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
  const submit = page.getByRole("button", { name: "Run audit" });
  const panel = page.getByRole("region", { name: "Lighthouse lab results" });

  await url.fill(firstUrl);
  await submit.click();
  await expect(panel.getByText("82 / 100", { exact: true })).toBeVisible();

  await url.fill(secondUrl);
  await expect(panel).toHaveCount(0);
  await submit.click();
  await expect(page.getByText("This page could not be reached.")).toBeVisible();
  await expect(panel).toHaveCount(0);

  await url.fill(firstUrl);
  await expect(panel).toHaveCount(0);
});

test("switching devices hides the old report until the new audit succeeds", async ({ page }) => {
  const url = page.getByRole("textbox", { name: "Webpage address" });
  const device = page.getByRole("combobox", { name: "Test device" });
  const submit = page.getByRole("button", { name: "Run audit" });
  const panel = page.getByRole("region", { name: "Lighthouse lab results" });

  await url.fill(firstUrl);
  await submit.click();
  await expect(panel.getByText("82 / 100", { exact: true })).toBeVisible();

  await device.selectOption("desktop");
  await expect(panel).toHaveCount(0);
  await submit.click();
  await expect(panel.getByText("96 / 100", { exact: true })).toBeVisible();
  await expect(panel).toContainText("Desktop");
  await expect(panel.getByText("82 / 100", { exact: true })).toHaveCount(0);
  await expect(device).toHaveValue("desktop");
});

test("field data at phone width shows the scope, date window, units and missing metrics separately", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("textbox", { name: "Webpage address" }).fill(firstUrl);
  await page.getByRole("button", { name: "Run audit" }).click();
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
