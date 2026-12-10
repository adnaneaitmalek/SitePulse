import { createHash, randomUUID } from "node:crypto";
import type { AuditReport, AuditRequest, AuditSnapshot, Device, FieldData } from "./contract.ts";
import { AuditError } from "./errors.ts";
import { validatePublicTarget } from "./public-target.ts";
import type { AuditStore } from "./store.ts";

type AuditDependencies = {
  store: AuditStore;
  runProvider: (url: string, device: Device) => Promise<AuditSnapshot>;
  dailyBudget: number;
  lookupField?: (finalUrl: string, device: Device) => Promise<FieldData>;
  validateTarget?: typeof validatePublicTarget;
  onCacheWriteFailure?: () => void;
};

type AuditResult = {
  snapshot: AuditSnapshot;
  cache: "hit" | "miss";
  field: FieldData;
};

export function createAuditService({
  store,
  runProvider,
  dailyBudget,
  lookupField,
  validateTarget = validatePublicTarget,
  onCacheWriteFailure = () => {},
}: AuditDependencies) {
  const inFlight = new Map<string, Promise<AuditResult>>();
  const prefix = "sitepulse:psi:v1";

  async function loadField(finalUrl: string, device: Device): Promise<FieldData> {
    if (!lookupField) return { status: "unavailable", reason: "not-configured" };
    try {
      return await lookupField(finalUrl, device);
    } catch {
      return { status: "unavailable", reason: "provider-error" };
    }
  }

  async function run(
    url: string,
    device: Device,
    cacheKey: string,
    fresh: boolean,
    cacheable: boolean,
  ): Promise<AuditResult> {
    async function cachedResult(): Promise<AuditResult | null> {
      const cached = cacheable && !fresh ? await store.get(cacheKey) : null;
      if (cached?.requestedUrl !== url || cached.device !== device) return null;
      await validateTarget(cached.finalUrl, true);
      return { snapshot: cached, cache: "hit", field: await loadField(cached.finalUrl, device) };
    }

    const cached = await cachedResult();
    if (cached) return cached;

    // The lease holds only a random owner token under a URL digest and outlives
    // the bounded provider run. Existing Redis quotas still apply independently.
    const lease = `${cacheKey}:pending`;
    const owner = randomUUID();
    if (!await store.acquire(lease, owner, 100)) throw new AuditError("AUDIT_PENDING", 10);

    try {
      const completed = await cachedResult();
      if (completed) return completed;

      const retryAfter = await store.consume(`${prefix}:quota:global`, dailyBudget, 86_400);
      if (retryAfter) throw new AuditError("AUDIT_CAPACITY", retryAfter);

      const providerSnapshot = await runProvider(url, device);
      const finalUrl = await validateTarget(providerSnapshot.finalUrl, true);
      const snapshot = { ...providerSnapshot, finalUrl };
      const field = loadField(finalUrl, device);
      if (cacheable && !new URL(finalUrl).search) {
        try {
          await store.put(cacheKey, snapshot);
        } catch {
          onCacheWriteFailure();
        }
      }
      return { snapshot, cache: "miss", field: await field };
    } finally {
      // The lease expires even if the process stops or Redis stops responding.
      await store.release(lease, owner).catch(() => {});
    }
  }

  return async function audit(input: AuditRequest, clientKey: string, requestId: string): Promise<AuditReport> {
    const retryAfter = await store.consume(`${prefix}:quota:client:${clientKey}`, 6, 60);
    if (retryAfter) throw new AuditError("RATE_LIMITED", retryAfter);

    const url = await validateTarget(input.url);
    const digest = createHash("sha256").update(url).digest("hex");
    const cacheKey = `${prefix}:report:${input.device}:${digest}`;
    const cacheable = !new URL(url).search;
    const fresh = input.fresh === true;
    const operationKey = `${cacheKey}:${fresh ? "fresh" : "normal"}`;

    let pending = inFlight.get(operationKey);
    const joined = Boolean(pending);
    if (!pending) {
      if (inFlight.size >= 8) throw new AuditError("AUDIT_CAPACITY", 10);
      pending = run(url, input.device, cacheKey, fresh, cacheable)
        .finally(() => inFlight.delete(operationKey));
      inFlight.set(operationKey, pending);
    }
    const { snapshot, cache, field } = await pending;
    return {
      ...snapshot,
      schemaVersion: 1,
      requestId,
      cache: joined && cache === "miss" ? "coalesced" : cache,
      field,
    };
  };
}
