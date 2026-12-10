import assert from "node:assert/strict";
import { test } from "node:test";
import type { AuditSnapshot } from "../app/lib/audits/contract.ts";
import { AuditError } from "../app/lib/audits/errors.ts";
import { auditHandler } from "../app/lib/audits/http.ts";
import { readJson } from "../app/lib/audits/json.ts";
import { normalizePageSpeed, runPageSpeed } from "../app/lib/audits/pagespeed.ts";
import { isPublicAddress, validatePublicTarget } from "../app/lib/audits/public-target.ts";
import { createAuditService } from "../app/lib/audits/service.ts";
import { auditClientKey, redisAuditStore, type AuditStore } from "../app/lib/audits/store.ts";

const url = "https://example.com/";
const fixture = {
  lighthouseResult: {
    lighthouseVersion: "13.0.0",
    fetchTime: "2026-12-08T14:45:00.000Z",
    finalUrl: url,
    configSettings: { formFactor: "mobile", throttlingMethod: "simulate" },
    categories: {
      performance: { score: 0.76, auditRefs: [{ id: "image-delivery" }] },
      accessibility: { score: 1 },
      "best-practices": { score: 0 },
      seo: { score: null },
    },
    audits: {
      "largest-contentful-paint": { numericValue: 1240, numericUnit: "millisecond" },
      "cumulative-layout-shift": { numericValue: 0, numericUnit: "unitless" },
      "total-blocking-time": { numericValue: 5, numericUnit: "invalid" },
      "image-delivery": {
        title: "Improve image delivery",
        score: 0.5,
        displayValue: "Estimated savings",
        details: { type: "opportunity", overallSavingsMs: 120 },
      },
    },
  },
};

function fails(code: string) {
  return (error: unknown) => error instanceof AuditError && error.code === code;
}

test("DNS policy accepts public addresses and rejects private, special-use and mixed results", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.1", "100.64.0.1", "169.254.0.1", "198.18.0.1",
    "203.0.113.5", "224.0.0.1", "::1", "::ffff:8.8.8.8", "fc00::1", "fe80::1", "2001:db8::1", "3fff::1"]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
  const allowed = ["93.184.216.34", "2606:4700::1111"];
  for (const ip of allowed) assert.equal(isPublicAddress(ip), true, ip);
  assert.equal(await validatePublicTarget("example.com", false, async () => allowed), url);
  await assert.rejects(validatePublicTarget(url, false, async () => [...allowed, "192.168.1.1"]), fails("UNSAFE_TARGET"));
  await assert.rejects(validatePublicTarget(url, true, async () => []), fails("UNSAFE_REDIRECT"));
  await assert.rejects(validatePublicTarget(url, false, async () => []), fails("TARGET_UNREACHABLE"));
  const unexpectedLookup = async () => assert.fail("Unsafe input reached DNS");
  await assert.rejects(validatePublicTarget("example.local", false, unexpectedLookup), fails("UNSAFE_TARGET"));
  await assert.rejects(validatePublicTarget("file:///local", true, unexpectedLookup), fails("UNSAFE_REDIRECT"));
});

test("normalization preserves measured zero, missing scores, known units and Lighthouse provenance", () => {
  const snapshot = normalizePageSpeed(fixture, url, "mobile");
  assert.deepEqual(snapshot.lab.scores, { performance: 0.76, accessibility: 1, "best-practices": 0, seo: null });
  assert.equal(snapshot.lab.runAt, fixture.lighthouseResult.fetchTime);
  assert.equal(snapshot.lab.lighthouseVersion, "13.0.0");
  assert.deepEqual(snapshot.lab.metrics.map(({ value, unit }) => [value, unit]), [[1240, "ms"], [0, "unitless"]]);
  assert.equal(snapshot.lab.findings[0].evidence.estimatedSavingsMs, 120);
  assert.throws(() => normalizePageSpeed(fixture, url, "desktop"), fails("PROVIDER_BAD_RESPONSE"));
  assert.throws(() => normalizePageSpeed({}, url, "mobile"), fails("PROVIDER_BAD_RESPONSE"));
  assert.throws(() => normalizePageSpeed({
    lighthouseResult: { ...fixture.lighthouseResult, runtimeError: { code: "ERRORED_DOCUMENT_REQUEST" } },
  }, url, "mobile"), fails("TARGET_UNREACHABLE"));
});

test("PageSpeed calls only the official endpoint with four categories and rejects provider failure safely", async () => {
  const result = await runPageSpeed(url, "mobile", "test-key", async (input, options) => {
    const outbound = new URL(String(input));
    assert.equal(outbound.origin, "https://www.googleapis.com");
    assert.equal(outbound.pathname, "/pagespeedonline/v5/runPagespeed");
    assert.equal(outbound.searchParams.get("url"), url);
    assert.equal(outbound.searchParams.has("key"), false);
    assert.equal(new Headers(options?.headers).get("x-goog-api-key"), "test-key");
    assert.equal(outbound.searchParams.get("strategy"), "MOBILE");
    assert.deepEqual(outbound.searchParams.getAll("category"), ["PERFORMANCE", "ACCESSIBILITY", "BEST_PRACTICES", "SEO"]);
    assert.equal(options?.redirect, "error");
    assert.equal(options?.cache, "no-store");
    return Response.json(fixture);
  });
  assert.equal(result.lab.scores.performance, 0.76);

  const desktop = await runPageSpeed(url, "desktop", "test-key", async (input) => {
    assert.equal(new URL(String(input)).searchParams.get("strategy"), "DESKTOP");
    return Response.json({ lighthouseResult: { ...fixture.lighthouseResult, configSettings: { formFactor: "desktop" } } });
  });
  assert.equal(desktop.device, "desktop");

  await assert.rejects(runPageSpeed(url, "mobile", "test-key",
    async () => new Response(null, { status: 429, headers: { "Retry-After": "32" } })),
  (error) => fails("PROVIDER_QUOTA")(error) && (error as AuditError).retryAfter === 32);
  await assert.rejects(runPageSpeed(url, "mobile", "test-key",
    async () => Response.json({ error: { errors: [{ reason: "dailyLimitExceeded" }] } }, { status: 403 })),
  fails("PROVIDER_QUOTA"));
  await assert.rejects(runPageSpeed(url, "mobile", "test-key",
    async () => { throw new Error("Provider details stay private"); }, AbortSignal.abort()),
  fails("PROVIDER_TIMEOUT"));
  await assert.rejects(runPageSpeed(url, "mobile", "test-key",
    async () => new Response("not JSON")),
  fails("PROVIDER_BAD_RESPONSE"));
});

function memoryStore(): AuditStore {
  const entries = new Map<string, AuditSnapshot>();
  const quotas = new Map<string, number>();
  const leases = new Map<string, string>();
  return {
    async consume(key, limit) {
      const count = quotas.get(key) ?? 0;
      if (count >= limit) return 20;
      quotas.set(key, count + 1);
      return 0;
    },
    async acquire(key, owner) {
      if (leases.has(key)) return false;
      leases.set(key, owner);
      return true;
    },
    async release(key, owner) {
      if (leases.get(key) === owner) leases.delete(key);
    },
    async get(key) { return entries.get(key) ?? null; },
    async put(key, report) { entries.set(key, report); },
  };
}

const allowPublic: typeof validatePublicTarget = (address, redirect) =>
  validatePublicTarget(address, redirect, async () => ["93.184.216.34"]);

test("concurrent audits coalesce, cache hits preserve timestamps, and a fresh audit uses quota", async () => {
  let calls = 0;
  const service = createAuditService({
    store: memoryStore(),
    dailyBudget: 2,
    validateTarget: allowPublic,
    async runProvider(address, device) {
      calls++;
      await new Promise<void>((resolve) => setImmediate(resolve));
      return normalizePageSpeed(fixture, address, device);
    },
  });
  const input = { url, device: "mobile" } as const;
  const [first, concurrent] = await Promise.all([service(input, "A", "first"), service(input, "B", "concurrent")]);
  assert.deepEqual(new Set([first.cache, concurrent.cache]), new Set(["miss", "coalesced"]));
  assert.equal(calls, 1);
  const cached = await service(input, "A", "third");
  assert.equal(cached.cache, "hit");
  assert.equal(cached.requestId, "third");
  assert.equal(cached.lab.runAt, first.lab.runAt);
  assert.equal((await service({ ...input, fresh: true }, "A", "fresh")).cache, "miss");
  await assert.rejects(service({ ...input, fresh: true }, "A", "exhausted"), fails("AUDIT_CAPACITY"));
  assert.equal(calls, 2);
});

test("unsafe final targets never produce or cache a report, and query URLs skip shared storage", async () => {
  let writes = 0;
  const store = memoryStore();
  store.put = async () => { writes++; };
  const service = createAuditService({
    store,
    dailyBudget: 3,
    validateTarget: allowPublic,
    async runProvider(address, device) {
      const result = normalizePageSpeed(fixture, address, device);
      return { ...result, finalUrl: address === url ? "https://example.internal/" : address };
    },
  });
  await assert.rejects(service({ url, device: "mobile" }, "A", "failed"), fails("UNSAFE_REDIRECT"));
  await service({ url: url + "?q=public", device: "mobile" }, "A", "query");
  assert.equal(writes, 0);
});

test("CrUX uses the checked final URL and a field failure preserves the lab report", async () => {
  const finalUrl = "https://example.com/final";
  const seen: string[] = [];
  const service = createAuditService({
    store: memoryStore(),
    dailyBudget: 1,
    validateTarget: allowPublic,
    async runProvider(address, device) {
      return { ...normalizePageSpeed(fixture, address, device), finalUrl };
    },
    async lookupField(address, device) {
      seen.push(`${address} ${device}`);
      throw new Error("Field lookup failed");
    },
  });
  const inputs = { url, device: "mobile" } as const;
  const first = await service(inputs, "A", "first");
  const second = await service(inputs, "A", "second");
  assert.equal(first.lab.scores.performance, 0.76);
  assert.deepEqual(first.field, { status: "unavailable", reason: "provider-error" });
  assert.equal(second.cache, "hit");
  assert.deepEqual(seen, [`${finalUrl} mobile`, `${finalUrl} mobile`]);
});

test("the HTTP boundary rejects cross-origin and invalid requests and sends safe errors without scores", async () => {
  const request = (payload: unknown, headers: HeadersInit = { "content-type": "application/json" }) =>
    new Request("http://localhost/api/audits", { method: "POST", headers, body: JSON.stringify(payload) });
  const input = { url, device: "mobile" };
  const handler = auditHandler(async () => { throw new AuditError("RATE_LIMITED", 12); }, () => "A");
  const rate = await handler(request(input));
  assert.equal(rate.status, 429);
  assert.equal(rate.headers.get("retry-after"), "12");
  assert.equal(rate.headers.get("cache-control"), "no-store");
  const response = await rate.json();
  assert.equal(response.requestId, rate.headers.get("x-request-id"));
  assert.deepEqual(Object.keys(response).sort(), ["error", "requestId"]);
  assert.equal(response.error.code, "RATE_LIMITED");
  assert.equal((await handler(request(input, { origin: "https://example.org" }))).status, 403);
  assert.equal((await handler(request(input, {
    host: "127.0.0.1:3000",
    origin: "http://127.0.0.1:3000",
    "content-type": "application/json",
  }))).status, 429);
  assert.equal((await handler(request({ ...input, fresh: "yes" }))).status, 400);
  assert.equal((await handler(request({ ...input, extra: "x".repeat(17_000) }))).status, 400);
  assert.equal((await auditHandler(null, () => "A")(request(input))).status, 503);
  assert.equal(await readJson(new Response(null), 4).catch(() => "blocked"), "blocked");
});

test("Redis admission fails closed and client identity ignores untrusted forwarding headers", async () => {
  const headers = new Headers({ "x-vercel-forwarded-for": "8.8.8.8", "x-forwarded-for": "1.1.1.1" });
  assert.equal(auditClientKey(headers, "secret", false), auditClientKey(new Headers(), "secret", false));
  assert.notEqual(auditClientKey(headers, "secret", true), auditClientKey(new Headers(), "secret", true));

  const store = redisAuditStore(new URL("https://example.com/"), "redis-test-token", async (input, options) => {
    assert.equal(String(input), url);
    assert.equal(options?.redirect, "error");
    const command = JSON.parse(String(options?.body));
    assert.equal(command[0], "EVAL");
    assert.deepEqual(command.slice(2), [1, "quota", 6, 60]);
    return Response.json({ error: "private datastore message" }, { status: 503 });
  });
  await assert.rejects(store.consume("quota", 6, 60), fails("AUDIT_UNAVAILABLE"));
});

test("the shared cache reads measured reports and discards malformed scores", async () => {
  const valid = normalizePageSpeed(fixture, url, "mobile");
  const malformed = { ...valid, lab: { ...valid.lab, scores: { ...valid.lab.scores, performance: "76" } } };
  const store = redisAuditStore(new URL(url), "redis-test-token", async (_input, options) => {
    const [command, key] = JSON.parse(String(options?.body));
    assert.equal(command, "GET");
    return Response.json({ result: JSON.stringify(key === "valid" ? valid : malformed) });
  });
  assert.deepEqual(await store.get("valid"), valid);
  assert.equal(await store.get("malformed"), null);
});

test("two instances sharing a lease avoid duplicate calls and reconnect to a completed cache entry", async () => {
  const store = memoryStore();
  let calls = 0;
  const running = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  const dependencies = {
    store,
    dailyBudget: 1,
    validateTarget: allowPublic,
    async runProvider() {
      calls++;
      running.resolve();
      await finish.promise;
      return normalizePageSpeed(fixture, url, "mobile");
    },
  };
  const instance1 = createAuditService(dependencies);
  const instance2 = createAuditService(dependencies);
  const input = { url, device: "mobile" } as const;
  const original = instance1(input, "A", "original");
  await running.promise;
  await assert.rejects(instance2(input, "A", "retry"), (error: unknown) =>
    error instanceof AuditError && error.code === "AUDIT_PENDING" && error.retryAfter === 10);
  assert.equal(calls, 1);
  finish.resolve();
  const first = await original;
  const resumed = await instance2(input, "A", "resumed");
  assert.equal(resumed.cache, "hit");
  assert.equal(resumed.lab.runAt, first.lab.runAt);
  assert.equal(calls, 1);
});

test("normalization separates measured scores from successful, failed, and missing document evidence", () => {
  const normalize = (audits: Record<string, unknown>) => normalizePageSpeed({
    lighthouseResult: { ...fixture.lighthouseResult, audits },
  }, url, "mobile");
  for (const [audit, expected] of [
    [{ score: 0, scoreDisplayMode: "binary", displayValue: "404" }, { state: "unsuccessful", statusCode: 404 }],
    [{ score: 0, scoreDisplayMode: "binary", displayValue: "no status" }, { state: "unsuccessful", statusCode: null }],
    [{ score: 1, scoreDisplayMode: "binary" }, { state: "passed", statusCode: null }],
    [{ score: 0, scoreDisplayMode: "error" }, { state: "unverified", statusCode: null }],
    [undefined, { state: "unverified", statusCode: null }],
  ] as const) {
    const result = normalize({ "http-status-code": audit });
    assert.deepEqual(result.lab.documentOutcome, expected);
    assert.equal(result.lab.scores.performance, 0.76);
  }
});

test("network evidence uses the final top-level document, excluding redirects and subresources", () => {
  const redirected = "https://example.com/after";
  const result = normalizePageSpeed({
    lighthouseResult: {
      ...fixture.lighthouseResult,
      mainDocumentUrl: redirected,
      finalUrl: redirected,
      finalDisplayedUrl: redirected + "#hash",
      audits: {
        "network-requests": { details: { items: [
          { url, resourceType: "Document", experimentalFromMainFrame: true, statusCode: 301 },
          { url: redirected, resourceType: "Document", experimentalFromMainFrame: true, statusCode: 200 },
          { url: redirected, resourceType: "Document", statusCode: 500 },
          { url: redirected, resourceType: "Image", experimentalFromMainFrame: true, statusCode: 404 },
        ] } },
      },
    },
  }, url, "mobile");
  assert.deepEqual(result.lab.documentOutcome, { state: "passed", statusCode: 200 });
  assert.equal(result.requestedUrl, url);
  assert.equal(result.finalUrl, redirected + "#hash");
});
