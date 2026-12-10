import type { AuditReport, Device } from "./audits/contract.ts";
import { hasPageQuery } from "./page-address.ts";

type Input = { url: string; device: Device; createdAt: number };
export type Journey = Input & (
  | { status: "queued" }
  | { status: "running"; startedAt?: number }
  | { status: "complete"; report: AuditReport }
  | { status: "failed"; message: string; retryAt: number; resume?: boolean }
);

const prefix = "sitepulse.audit.";
const day = 24 * 60 * 60 * 1000;
const privateRetention = 15 * 60 * 1000;
const idPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

function memoryOnly(item: Journey) {
  return hasPageQuery(item.url) || (item.status === "complete" && hasPageQuery(item.report.finalUrl));
}

export function createJourneyStorage(getStorage: () => Storage, now = Date.now) {
  const memory = new Map<string, string>();

  function readRaw(id: string) {
    try {
      return memory.get(id) ?? getStorage().getItem(prefix + id);
    } catch {
      return memory.get(id) ?? null;
    }
  }

  function removeStored(id: string) {
    try {
      getStorage().removeItem(prefix + id);
    } catch {
      // Storage can become unavailable during a session.
    }
  }

  function remove(id: string) {
    memory.delete(id);
    removeStored(id);
  }

  function entry(id: string) {
    if (!idPattern.test(id)) return null;
    const raw = readRaw(id);
    if (!raw) return null;
    try {
      const item = JSON.parse(raw) as Journey;
      if (typeof item?.url === "string" && (item.device === "mobile" || item.device === "desktop") &&
          Number.isFinite(item.createdAt) && item.createdAt <= now() &&
          ["queued", "running", "failed", "complete"].includes(item.status)) {
        const sensitive = memoryOnly(item);
        const expiresAt = item.createdAt + (sensitive ? privateRetention : day);
        if (expiresAt > now() && (!sensitive || memory.has(id))) return { id, raw, item, expiresAt };
      }
    } catch {
      // Discard corrupt browser records.
    }
    remove(id);
    return null;
  }

  function entries() {
    const ids = new Set(memory.keys());
    try {
      const storage = getStorage();
      for (let index = 0; index < storage.length; index++) {
        const key = storage.key(index);
        if (key?.startsWith(prefix)) ids.add(key.slice(prefix.length));
      }
    } catch {
      // In-memory recovery still works with storage blocked.
    }
    return Array.from(ids, entry).filter((item) => item !== null);
  }

  function write(id: string, journey: Journey) {
    const value = JSON.stringify(journey);
    if (memoryOnly(journey)) {
      removeStored(id);
    } else {
      try {
        getStorage().setItem(prefix + id, value);
        memory.delete(id);
        return;
      } catch {
        // Keep the last persisted input if quota is exceeded while saving the result.
      }
    }
    memory.set(id, value);
  }

  function sweep() {
    const expires = entries().map(({ expiresAt }) => expiresAt);
    return expires.length ? Math.min(...expires) : null;
  }

  return { entry, entries, write, remove, sweep };
}
