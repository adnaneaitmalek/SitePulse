import assert from "node:assert/strict";
import { test } from "node:test";
import { createCruxLookup, normalizeCrux } from "../app/lib/audits/crux.ts";
import type { CruxFormFactor } from "../app/lib/audits/contract.ts";
import type { CruxCache } from "../app/lib/audits/store.ts";

const url = "https://example.com/guide";
const origin = "https://example.com";
const dates = {
  firstDate: { year: 2026, month: 11, day: 10 },
  lastDate: { year: 2026, month: 12, day: 7 },
};
const lcp = "largest_contentful_paint";
const inp = "interaction_to_next_paint";
const cls = "cumulative_layout_shift";

function response(key: { url: string } | { origin: string }, formFactor: CruxFormFactor, values: Record<string, unknown>) {
  return {
    record: {
      key: { ...key, formFactor },
      collectionPeriod: dates,
      metrics: Object.fromEntries(Object.entries(values).map(([metricId, p75]) => [metricId, { percentiles: { p75 } }])),
    },
  };
}

function memoryCache() {
  const data = new Map<string, { value: unknown; ttl: number }>();
  let charges = 0;
  const cache: CruxCache = {
    async readCrux(key) { return data.get(key)?.value; },
    async writeCrux(key, value, ttl) { data.set(key, { value, ttl }); },
    async consume(_key, limit, window) {
      assert.equal(limit, 100);
      assert.equal(window, 60);
      charges++;
      return 0;
    },
  };
  return { cache, data, get charges() { return charges; } };
}

const noData = () => Response.json({ error: { status: "NOT_FOUND" } }, { status: 404 });

test("CrUX preserves p75 units, a true zero, inclusive boundaries and the published dates", () => {
  const report = normalizeCrux(response({ url }, "PHONE", { [lcp]: 2500, [inp]: 200, [cls]: "0.10" }), "url", url, "PHONE");
  assert.deepEqual(report.metrics, {
    lcp: { p75: 2500, unit: "ms", rating: "good" },
    inp: { p75: 200, unit: "ms", rating: "good" },
    cls: { p75: 0.1, unit: "unitless", rating: "good" },
  });
  assert.deepEqual(report.collectionPeriod, { firstDate: "2026-11-10", lastDate: "2026-12-07" });
  assert.equal(report.assessment, "pass");

  const desktop = normalizeCrux(response({ url }, "DESKTOP", { [lcp]: 4000, [inp]: 501, [cls]: "0.00" }), "url", url, "DESKTOP");
  assert.equal(desktop.metrics.lcp?.rating, "needs-improvement");
  assert.equal(desktop.metrics.inp?.rating, "poor");
  assert.equal(desktop.metrics.cls?.p75, 0);
  assert.equal(desktop.assessment, "fail");

  const partial = normalizeCrux(response({ url }, "PHONE", { [lcp]: 4001, [inp]: null, [cls]: "0.25" }), "url", url, "PHONE");
  assert.equal(partial.metrics.inp, null);
  assert.equal(partial.metrics.lcp?.rating, "poor");
  assert.equal(partial.metrics.cls?.rating, "needs-improvement");
  assert.equal(partial.assessment, "incomplete");
});

test("CrUX rejects malformed windows, units, and mismatched record identity", () => {
  assert.throws(() => normalizeCrux(response({ origin }, "PHONE", {}), "url", url, "PHONE"));
  assert.throws(() => normalizeCrux(response({ url }, "DESKTOP", {}), "url", url, "PHONE"));
  assert.throws(() => normalizeCrux(response({ url }, "PHONE", { [lcp]: "2500" }), "url", url, "PHONE"));
  assert.throws(() => normalizeCrux(response({ url }, "PHONE", { [cls]: "" }), "url", url, "PHONE"));
  const invalidDate = response({ url }, "PHONE", {});
  invalidDate.record.collectionPeriod = { ...dates, lastDate: { year: 2026, month: 2, day: 30 } };
  assert.throws(() => normalizeCrux(invalidDate, "url", url, "PHONE"));
  const shortWindow = response({ url }, "PHONE", {});
  shortWindow.record.collectionPeriod = { ...dates, lastDate: { year: 2026, month: 12, day: 6 } };
  assert.throws(() => normalizeCrux(shortWindow, "url", url, "PHONE"));

  const canonical = { ...response({ url: url + "/" }, "PHONE", {}), urlNormalizationDetails: { originalUrl: url, normalizedUrl: url + "/" } };
  assert.equal(normalizeCrux(canonical, "url", url, "PHONE").address, url + "/");
  const otherOrigin = "https://example.org/guide";
  assert.throws(() => normalizeCrux({
    ...response({ url: otherOrigin }, "PHONE", {}),
    urlNormalizationDetails: { originalUrl: url, normalizedUrl: otherOrigin },
  }, "url", url, "PHONE"));
});

test("a partial page record stays page-level and uses the matching device after stripping query data", async () => {
  const m = memoryCache();
  const calls: unknown[] = [];
  const read = createCruxLookup("fixture-key", m.cache, async (input, init) => {
    assert.equal(String(input), "https://chromeuxreport.googleapis.com/v1/records:queryRecord");
    assert.equal(init?.redirect, "error");
    assert.equal(new Headers(init?.headers).get("x-goog-api-key"), "fixture-key");
    calls.push(JSON.parse(String(init?.body)));
    return Response.json(response({ url }, "DESKTOP", { [lcp]: 1000 }));
  });
  const found = await read(url + "?campaign=public#top", "desktop");
  assert.equal(found.status, "available");
  if (found.status !== "available") return;
  assert.equal(found.scope, "url");
  assert.equal(found.metrics.inp, null);
  assert.deepEqual(calls, [{ url, formFactor: "DESKTOP", metrics: [lcp, inp, cls] }]);
  assert.deepEqual(await read(url, "desktop"), found);
  assert.equal(m.charges, 1);
  assert.equal([...m.data.values()][0].ttl, 86_400);
});

test("confirmed page absence falls back to the same-device origin and caches each scope separately", async () => {
  const m = memoryCache();
  const calls: unknown[] = [];
  const read = createCruxLookup("fixture-key", m.cache, async (_input, init) => {
    const body = JSON.parse(String(init?.body));
    calls.push(body);
    return body.url ? noData() : Response.json(response({ origin }, "PHONE", { [lcp]: 2501, [inp]: 250, [cls]: "0.26" }));
  });
  const value = await read(url, "mobile");
  assert.equal(value.status, "available");
  if (value.status !== "available") return;
  assert.equal(value.scope, "origin");
  assert.equal(value.address, origin);
  assert.equal(value.assessment, "fail");
  assert.deepEqual(calls, [
    { url, formFactor: "PHONE", metrics: [lcp, inp, cls] },
    { origin, formFactor: "PHONE", metrics: [lcp, inp, cls] },
  ]);
  assert.deepEqual([...m.data.values()].map((entry) => entry.ttl), [3600, 86_400]);
  assert.deepEqual(await read(url, "mobile"), value);
  assert.equal(m.charges, 2);
});

test("no coverage, errors, malformed responses and timeouts remain distinct", async () => {
  const m = memoryCache();
  const empty = createCruxLookup("fixture-key", m.cache, async () => noData());
  assert.deepEqual(await empty(url, "mobile"), { status: "no-data", formFactor: "PHONE" });
  assert.deepEqual(await empty(url, "desktop"), { status: "no-data", formFactor: "DESKTOP" });
  assert.equal(m.charges, 4);
  await empty(url, "mobile");
  assert.equal(m.charges, 4);

  for (const [providerResponse, reason] of [
    [() => Response.json({ error: { status: "PERMISSION_DENIED" } }, { status: 403 }), "provider-error"],
    [() => new Response(null, { status: 429 }), "rate-limited"],
    [() => Response.json({}), "provider-error"],
  ] as const) {
    const isolated = memoryCache();
    const read = createCruxLookup("fixture-key", isolated.cache, async () => providerResponse());
    assert.deepEqual(await read(url, "mobile"), { status: "unavailable", reason });
    assert.equal(isolated.charges, 1);
    assert.equal(isolated.data.size, 0);
  }

  const limited = memoryCache();
  limited.cache.consume = async () => 15;
  const limitedLookup = createCruxLookup("fixture-key", limited.cache, async () => assert.fail("Budget denied"));
  assert.deepEqual(await limitedLookup(url, "mobile"), { status: "unavailable", reason: "rate-limited" });

  const slow = memoryCache();
  const controller = new AbortController();
  const timeoutLookup = createCruxLookup("fixture-key", slow.cache, async (_input, init) => {
    controller.abort();
    init?.signal?.throwIfAborted();
    return new Response("{}");
  });
  assert.deepEqual(await timeoutLookup(url, "mobile", controller.signal), { status: "unavailable", reason: "timeout" });
});
