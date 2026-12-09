import { createHash } from "node:crypto";
import type { AuditReport, AuditRequest, AuditSnapshot, Device } from "./contract.ts";
import { AuditError } from "./errors.ts";
import { validatePublicTarget } from "./public-target.ts";
import type { AuditStore } from "./store.ts";

type AuditDependencies = {
  store: AuditStore;
  runProvider: (url: string, device: Device) => Promise<AuditSnapshot>;
  dailyBudget: number;
  validateTarget?: typeof validatePublicTarget;
  onCacheWriteFailure?: () => void;
};

type LabResult = {
  snapshot: AuditSnapshot;
  cache: "hit" | "miss";
};

export function createAuditService({
  store,
  runProvider,
  dailyBudget,
  validateTarget = validatePublicTarget,
  onCacheWriteFailure = () => {},
}: AuditDependencies) {
  const inFlight = new Map<string, Promise<LabResult>>();
  const prefix = "sitepulse:psi:v1";

  async function run(
    url: string,
    device: Device,
    cacheKey: string,
    fresh: boolean,
    cacheable: boolean,
  ): Promise<LabResult> {
    const cached = cacheable && !fresh ? await store.get(cacheKey) : null;
    if (cached?.requestedUrl === url && cached.device === device) {
      await validateTarget(cached.finalUrl, true);
      return { snapshot: cached, cache: "hit" };
    }

    const retryAfter = await store.consume(`${prefix}:quota:global`, dailyBudget, 86_400);
    if (retryAfter) throw new AuditError("AUDIT_CAPACITY", retryAfter);

    const providerSnapshot = await runProvider(url, device);
    const finalUrl = await validateTarget(providerSnapshot.finalUrl, true);
    const snapshot = { ...providerSnapshot, finalUrl };
    if (cacheable && !new URL(finalUrl).search) {
      try {
        await store.put(cacheKey, snapshot);
      } catch {
        onCacheWriteFailure();
      }
    }
    return { snapshot, cache: "miss" };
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
    const { snapshot, cache } = await pending;
    return {
      ...snapshot,
      schemaVersion: 1,
      requestId,
      cache: joined && cache === "miss" ? "coalesced" : cache,
      field: { status: "unavailable", reason: "not-integrated" },
    };
  };
}
