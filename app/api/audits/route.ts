import { auditConfig } from "../../lib/audits/config";
import { auditHandler } from "../../lib/audits/http";
import { runPageSpeed } from "../../lib/audits/pagespeed";
import { createAuditService } from "../../lib/audits/service";
import { auditClientKey, redisAuditStore } from "../../lib/audits/store";

export const runtime = "nodejs";
export const maxDuration = 90;

const config = auditConfig();

export const POST = config
  ? auditHandler(createAuditService({
      store: redisAuditStore(config.endpoint, config.token),
      runProvider: (url, device) => runPageSpeed(url, device, config.apiKey),
      dailyBudget: config.dailyBudget,
      onCacheWriteFailure: () => console.warn(JSON.stringify({ event: "sitepulse.audit.cache_write_failed" })),
    }), (request) => auditClientKey(request.headers, config.token, process.env.VERCEL === "1"))
  : auditHandler(null, () => "");
