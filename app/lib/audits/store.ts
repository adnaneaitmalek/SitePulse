import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { categories, type AuditSnapshot } from "./contract.ts";
import { AuditError } from "./errors.ts";
import { isDocumentOutcome } from "./document-outcome.ts";
import { readJson, record } from "./json.ts";

export interface AuditStore {
  consume(key: string, limit: number, seconds: number, deadline?: AbortSignal): Promise<number>;
  get(key: string): Promise<AuditSnapshot | null>;
  put(key: string, report: AuditSnapshot): Promise<void>;
  acquire(key: string, owner: string, seconds: number): Promise<boolean>;
  release(key: string, owner: string): Promise<void>;
}

export interface CruxCache extends Pick<AuditStore, "consume"> {
  // Undefined is a cache miss. Null is a confirmed absence of coverage.
  readCrux(key: string, deadline: AbortSignal): Promise<unknown>;
  writeCrux(key: string, value: unknown, ttl: number, deadline: AbortSignal): Promise<void>;
}

const consumeQuota = `
local count = tonumber(redis.call("GET", KEYS[1]) or "0")
if count >= tonumber(ARGV[1]) then
  return math.max(1, redis.call("TTL", KEYS[1]))
end
if count == 0 then
  redis.call("SET", KEYS[1], 1, "EX", ARGV[2])
else
  redis.call("INCR", KEYS[1])
end
return 0
`;

const releaseLease = `
if redis.call("GET", KEYS[1]) == ARGV[1] then
  return redis.call("DEL", KEYS[1])
end
return 0
`;

export function auditClientKey(headers: Headers, secret: string, onVercel: boolean): string {
  const forwarded = onVercel ? headers.get("x-vercel-forwarded-for") : null;
  const source = forwarded && isIP(forwarded) ? forwarded : "shared";
  return createHmac("sha256", secret).update(source).digest("hex");
}

function isCachedSnapshot(value: unknown): value is AuditSnapshot {
  const cached = record(value);
  const lab = record(cached?.lab);
  const scores = record(lab?.scores);
  if (typeof cached?.requestedUrl !== "string" || typeof cached.finalUrl !== "string" ||
      (cached.device !== "mobile" && cached.device !== "desktop") ||
      lab?.provider !== "google-pagespeed-insights-v5" || typeof lab.lighthouseVersion !== "string" ||
      typeof lab.runAt !== "string" || !Number.isFinite(Date.parse(lab.runAt)) ||
      (lab.throttlingMethod !== null && typeof lab.throttlingMethod !== "string") ||
      (lab.documentOutcome !== undefined && !isDocumentOutcome(lab.documentOutcome)) ||
      !scores || !Array.isArray(lab.metrics) || !Array.isArray(lab.findings)) return false;

  const validScore = (score: unknown) => typeof score === "number" && score >= 0 && score <= 1;
  return categories.some((category) => validScore(scores[category])) &&
    categories.every((category) => scores[category] === null || validScore(scores[category])) &&
    lab.metrics.every((value) => {
      const metric = record(value);
      return typeof metric?.id === "string" && typeof metric.label === "string" &&
        typeof metric.value === "number" && Number.isFinite(metric.value) && metric.value >= 0 &&
        (metric.unit === "ms" || metric.unit === "unitless");
    }) &&
    lab.findings.every((value) => {
      const finding = record(value);
      const evidence = record(finding?.evidence);
      return typeof finding?.id === "string" && typeof finding.title === "string" &&
        categories.some((category) => category === finding.category) &&
        (finding.score === null || validScore(finding.score)) && Boolean(evidence) &&
        (evidence?.displayValue === null || typeof evidence?.displayValue === "string") &&
        (evidence?.estimatedSavingsMs === null ||
          (typeof evidence?.estimatedSavingsMs === "number" &&
            Number.isFinite(evidence.estimatedSavingsMs) && evidence.estimatedSavingsMs >= 0));
    });
}

export function redisAuditStore(endpoint: URL, token: string, fetcher = fetch): AuditStore & CruxCache {
  async function run(command: (string | number)[], deadline?: AbortSignal) {
    const timeout = AbortSignal.timeout(2_000);
    try {
      const response = await fetcher(endpoint, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(command),
        signal: deadline ? AbortSignal.any([deadline, timeout]) : timeout,
        redirect: "error",
        cache: "no-store",
      });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error("Redis request failed");
      }
      const body = record(await readJson(response, 128 * 1024));
      if (!body || !Object.hasOwn(body, "result")) throw new Error("Redis returned no result");
      return body.result;
    } catch {
      throw new AuditError("AUDIT_UNAVAILABLE");
    }
  }

  return {
    async consume(key, limit, seconds, deadline) {
      const result = await run(["EVAL", consumeQuota, 1, key, limit, seconds], deadline);
      if (typeof result !== "number" || !Number.isInteger(result) || result < 0) {
        throw new AuditError("AUDIT_UNAVAILABLE");
      }
      return result;
    },
    async acquire(key, owner, seconds) {
      const result = await run(["SET", key, owner, "NX", "EX", seconds]);
      if (result === "OK") return true;
      if (result === null) return false;
      throw new AuditError("AUDIT_UNAVAILABLE");
    },
    async release(key, owner) {
      await run(["EVAL", releaseLease, 1, key, owner]);
    },
    async get(key) {
      const cached = await run(["GET", key]);
      if (cached === null) return null;
      if (typeof cached !== "string") throw new AuditError("AUDIT_UNAVAILABLE");
      try {
        const snapshot: unknown = JSON.parse(cached);
        return isCachedSnapshot(snapshot) ? snapshot : null;
      } catch {
        return null;
      }
    },
    async put(key, report) {
      await run(["SET", key, JSON.stringify(report), "EX", 900]);
    },
    async readCrux(key, deadline) {
      const cached = await run(["GET", key], deadline);
      if (typeof cached !== "string") return undefined;
      try {
        return JSON.parse(cached) as unknown;
      } catch {
        return undefined;
      }
    },
    async writeCrux(key, value, ttl, deadline) {
      await run(["SET", key, JSON.stringify(value), "EX", ttl], deadline);
    },
  };
}
