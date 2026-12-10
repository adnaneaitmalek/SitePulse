import assert from "node:assert/strict";
import { test } from "node:test";
import { createJourneyStorage, type Journey } from "../app/lib/audit-journey-storage.ts";
import type { AuditReport } from "../app/lib/audits/contract.ts";

const id = "a0000000-0000-0000-0000-000000000001";
const key = "sitepulse.audit." + id;
const day = 24 * 60 * 60 * 1000;

function setup() {
  let time = day;
  let rejectWrites = false;
  const data = new Map<string, string>();
  const disk: Storage = {
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => Array.from(data.keys())[index] ?? null,
    get length() { return data.size; },
    removeItem: (key) => { data.delete(key); },
    setItem: (key, value) => {
      if (rejectWrites) throw new DOMException("Quota exceeded", "QuotaExceededError");
      data.set(key, value);
    },
  };
  const store = createJourneyStorage(() => disk, () => time);
  const input = { url: "https://example.com/", device: "mobile", createdAt: time, status: "running" } satisfies Journey;
  return { disk, store, input, advance: (delta: number) => { time += delta; },
    quota: (blocked: boolean) => { rejectWrites = blocked; } };
}

test("expiry purges persisted and fallback records on access and a lifecycle sweep", () => {
  const { disk, store, input, advance, quota } = setup();
  store.write(id, input);
  assert.ok(disk.getItem(key));
  advance(day);
  assert.equal(store.entry(id), null);
  assert.equal(disk.getItem(key), null);
  quota(true);
  store.write(id, { ...input, createdAt: input.createdAt + day });
  assert.ok(store.entry(id));
  advance(day);
  assert.equal(store.sweep(), null);
  assert.equal(store.entry(id), null);
});

test("quota failure keeps the report in memory and storage can recover", () => {
  const { disk, store, input, quota } = setup();
  store.write(id, input);
  quota(true);
  const failed = { ...input, status: "failed", message: "Try again", retryAt: 0 } satisfies Journey;
  store.write(id, failed);
  assert.equal(store.entry(id)?.item.status, "failed");
  assert.equal(JSON.parse(disk.getItem(key)!).status, "running");
  quota(false);
  store.write(id, failed);
  assert.equal(JSON.parse(disk.getItem(key)!).status, "failed");
});

test("query URLs never reach session storage and expire from memory in fifteen minutes", () => {
  const { disk, store, input, advance } = setup();
  const privateInput = { ...input, url: input.url + "?q=private" };
  store.write(id, privateInput);
  assert.equal(disk.getItem(key), null);
  assert.deepEqual(store.entry(id)?.item, privateInput);
  advance(15 * 60 * 1000);
  assert.equal(store.sweep(), null);

  disk.setItem(key, JSON.stringify(privateInput));
  assert.equal(store.entry(id), null);
  assert.equal(disk.getItem(key), null);
});

test("a query-bearing redirect removes the previously persisted intent", () => {
  const { disk, store, input } = setup();
  store.write(id, input);
  const report = { finalUrl: input.url + "?q=private" } as AuditReport;
  store.write(id, { ...input, status: "complete", report });
  assert.equal(disk.getItem(key), null);
  assert.equal(store.entry(id)?.item.status, "complete");
});
