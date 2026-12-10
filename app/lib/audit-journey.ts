import { useSyncExternalStore } from "react";
import type { AuditFailure, AuditReport, Device } from "./audits/contract";

type Input = { url: string; device: Device; createdAt: number };
type Journey = Input & (
  | { status: "queued" | "running" }
  | { status: "complete"; report: AuditReport }
  | { status: "failed"; message: string; retryAt: number }
);

const prefix = "sitepulse.audit.";
const retention = 24 * 60 * 60 * 1000;
const active = new Set<string>();
const memory = new Map<string, string>();
const changes = new EventTarget();
const interrupted = "The analysis was interrupted. Retry when you’re ready.";

function subscribe(notify: () => void) {
  changes.addEventListener("change", notify);
  return () => changes.removeEventListener("change", notify);
}

function snapshot(id: string) {
  if (!/^[\da-f-]{36}$/i.test(id)) return null;
  try {
    return memory.get(id) ?? sessionStorage.getItem(prefix + id);
  } catch {
    return memory.get(id) ?? null;
  }
}

function parse(raw: string | null): Journey | null {
  if (!raw) return null;
  try {
    const item = JSON.parse(raw) as Journey;
    return Date.now() - item.createdAt < retention ? item : null;
  } catch {
    return null;
  }
}

function read(id: string) {
  return parse(snapshot(id));
}

export function useJourney(id: string) {
  const raw = useSyncExternalStore(subscribe, () => snapshot(id), () => undefined);
  if (raw === undefined) return undefined;
  const journey = parse(raw);
  if (journey?.status === "running" && !active.has(id)) {
    return { ...journey, status: "failed", message: interrupted, retryAt: 0 } satisfies Journey;
  }
  return journey;
}

function save(id: string, journey: Journey, requireStorage = false) {
  const value = JSON.stringify(journey);
  try {
    sessionStorage.setItem(prefix + id, value);
    memory.delete(id);
  } catch (error) {
    if (requireStorage) throw error;
    memory.set(id, value);
  }
  changes.dispatchEvent(new Event("change"));
}

export function createJourney(url: string, device: Device) {
  const entries = Object.keys(sessionStorage).filter((key) => key.startsWith(prefix)).map((key) => ({
    id: key.slice(prefix.length),
    item: parse(sessionStorage.getItem(key)),
  })).sort((a, b) => (b.item?.createdAt ?? 0) - (a.item?.createdAt ?? 0));

  entries.forEach(({ id, item }, index) => {
    if ((!item || index >= 4) && !active.has(id)) {
      sessionStorage.removeItem(prefix + id);
      memory.delete(id);
    }
  });

  const id = crypto.randomUUID();
  save(id, { url, device, createdAt: Date.now(), status: "queued" }, true);
  return id;
}

// Only the submitting tab runs the POST. Route changes leave the request intact.
export async function runJourney(id: string, retry = false) {
  const previous = read(id);
  if (!previous || active.has(id) || previous.status === "complete") return;
  if (retry) {
    if (previous.status === "queued" || (previous.status === "failed" && previous.retryAt > Date.now())) return;
  } else if (previous.status !== "queued") return;

  const { url, device, createdAt } = previous;
  const input = { url, device, createdAt };
  active.add(id);

  let result: Journey;
  try {
    // Persist intent before sending a request that could consume provider quota.
    save(id, { ...input, status: "running" }, true);
    const response = await fetch("/api/audits", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url, device }),
      signal: AbortSignal.timeout(100_000),
    });
    if (response.ok) {
      const report = await response.json() as AuditReport;
      if (report.schemaVersion !== 1 || report.requestedUrl !== url || report.device !== device) {
        throw new Error("Unexpected audit response");
      }
      result = { ...input, status: "complete", report };
    } else {
      const { error } = await response.json() as AuditFailure;
      const wait = Number(response.headers.get("retry-after"));
      result = {
        ...input,
        status: "failed",
        message: error?.message ?? interrupted,
        retryAt: Number.isFinite(wait) && wait > 0 ? Date.now() + wait * 1000 : 0,
      };
    }
  } catch {
    result = { ...input, status: "failed", message: interrupted, retryAt: 0 };
  }

  active.delete(id);
  save(id, result);
}
