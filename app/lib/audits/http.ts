import { randomUUID } from "node:crypto";
import { MAX_ADDRESS_LENGTH } from "../page-address.ts";
import type { AuditRequest, FieldData } from "./contract.ts";
import { AuditError } from "./errors.ts";
import { readJson, record } from "./json.ts";
import type { createAuditService } from "./service.ts";

type Audit = ReturnType<typeof createAuditService>;

function log(
  requestId: string,
  start: number,
  outcome: string,
  device?: AuditRequest["device"],
  cache?: string,
  field?: FieldData,
) {
  console.info(JSON.stringify({
    event: "sitepulse.audit",
    provider: "google-pagespeed-insights-v5",
    requestId,
    durationMs: Math.round(performance.now() - start),
    outcome,
    device,
    cache,
    fieldStatus: field?.status,
    fieldReason: field?.status === "unavailable" ? field.reason : undefined,
  }));
}

export function auditHandler(audit: Audit | null, clientKey: (request: Request) => string) {
  return async (request: Request): Promise<Response> => {
    const requestId = randomUUID();
    const started = performance.now();
    const headers = new Headers({ "cache-control": "no-store", "x-request-id": requestId });
    let requestedDevice: AuditRequest["device"] | undefined;
    try {
      const origin = request.headers.get("origin");
      if (origin !== null) {
        // Next can normalize the request URL's hostname. Match the browser-facing Host.
        const route = new URL(request.url);
        const host = request.headers.get("host") ?? route.host;
        const scheme = process.env.VERCEL === "1" ? "https:" : route.protocol;
        const expected = URL.parse(`${scheme}//${host}`);
        if (origin !== expected?.origin) throw new AuditError("CROSS_ORIGIN");
      }

      const contentType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
      if (contentType !== "application/json") throw new AuditError("INVALID_REQUEST");
      const body = record(await readJson(request, 16_384, AbortSignal.timeout(5_000)).catch(() => undefined));
      const device = body?.device;
      const url = body?.url;
      const fresh = body?.fresh;
      if ((device !== "mobile" && device !== "desktop") || typeof url !== "string" ||
          !url.trim() || url.length > MAX_ADDRESS_LENGTH || (fresh !== undefined && typeof fresh !== "boolean")) {
        throw new AuditError("INVALID_REQUEST");
      }

      requestedDevice = device;
      if (!audit) throw new AuditError("AUDIT_UNAVAILABLE");
      const result = await audit({ url, device, fresh }, clientKey(request), requestId);
      log(requestId, started, "success", device, result.cache, result.field);
      return Response.json(result, { headers });
    } catch (error) {
      const failure = error instanceof AuditError ? error : new AuditError("AUDIT_UNAVAILABLE");
      if (failure.retryAfter) headers.set("retry-after", String(failure.retryAfter));
      log(requestId, started, failure.code, requestedDevice);
      return Response.json({ requestId, error: { code: failure.code, message: failure.message } }, {
        status: failure.status,
        headers,
      });
    }
  };
}
