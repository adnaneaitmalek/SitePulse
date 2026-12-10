import { useSyncExternalStore } from "react";
import { createJourneyStorage, type Journey } from "./audit-journey-storage";
import type { AuditFailure, AuditReport, Device } from "./audits/contract";

const storage = createJourneyStorage(() => sessionStorage);
const active = new Set<string>();
const changes = new EventTarget();
const interrupted = "The analysis was interrupted. Reconnect to check whether it can be recovered.";
let listening = false;
let expiryTimer: ReturnType<typeof setTimeout> | undefined;

function sweep() {
  clearTimeout(expiryTimer);
  const expires = storage.sweep();
  if (expires !== null) expiryTimer = setTimeout(sweep, Math.max(1, expires - Date.now()));
  changes.dispatchEvent(new Event("change"));
}

function subscribe(notify: () => void) {
  if (!listening) {
    listening = true;
    window.addEventListener("pageshow", sweep);
    window.addEventListener("pagehide", sweep);
    document.addEventListener("visibilitychange", sweep);
    sweep();
  }
  changes.addEventListener("change", notify);
  return () => changes.removeEventListener("change", notify);
}

export function useJourney(id: string) {
  const raw = useSyncExternalStore(subscribe, () => storage.entry(id)?.raw ?? null, () => undefined);
  if (raw === null || raw === undefined) return raw;
  const journey = JSON.parse(raw) as Journey;
  if (journey.status === "running" && !active.has(id)) {
    return { ...journey, status: "failed", message: interrupted, retryAt: 0, resume: true } satisfies Journey;
  }
  return journey;
}

function save(id: string, journey: Journey) {
  storage.write(id, journey);
  sweep();
}

export function createJourney(url: string, device: Device) {
  const entries = storage.entries().sort((a, b) => b.item.createdAt - a.item.createdAt);
  const existing = entries.find(({ item }) => item.url === url && item.device === device &&
    (item.status === "queued" || item.status === "running" ||
      (item.status === "failed" && (item.resume || item.retryAt > Date.now()))));
  if (existing) return existing.id;

  entries.filter(({ id }) => !active.has(id)).slice(4).forEach(({ id }) => storage.remove(id));
  const id = crypto.randomUUID();
  save(id, { url, device, createdAt: Date.now(), status: "queued" });
  return id;
}

// Client-side navigation leaves the request intact. Reload recovery is explicit.
export async function runJourney(id: string, retry = false) {
  const previous = storage.entry(id)?.item;
  if (!previous || active.has(id) || previous.status === "complete") return;
  if (retry) {
    if (previous.status === "queued" || (previous.status === "failed" && previous.retryAt > Date.now())) return;
  } else if (previous.status !== "queued") return;

  const { url, device, createdAt } = previous;
  const input = { url, device, createdAt };
  active.add(id);
  save(id, { ...input, status: "running", startedAt: Date.now() });

  let result: Journey;
  try {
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
        retryAt: Number.isSafeInteger(wait) && wait > 0 ? Date.now() + wait * 1000 : 0,
        resume: error?.code === "AUDIT_PENDING",
      };
    }
  } catch {
    result = { ...input, status: "failed", message: interrupted, retryAt: 0, resume: true };
  }

  active.delete(id);
  if (storage.entry(id)) save(id, result);
  else sweep();
}
