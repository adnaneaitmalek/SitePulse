import { auditConfig } from "../../lib/audits/config";
import { createCruxLookup } from "../../lib/audits/crux";
import { auditHandler } from "../../lib/audits/http";
import { runPageSpeed } from "../../lib/audits/pagespeed";
import { createAuditService } from "../../lib/audits/service";
import { auditClientKey, redisAuditStore } from "../../lib/audits/store";

export const runtime = "nodejs";
export const maxDuration = 90;

const config = auditConfig();
const store = config && redisAuditStore(config.endpoint, config.token);

export const POST = config && store
  ? auditHandler(createAuditService({
      store,
      runProvider: (url, device) => runPageSpeed(url, device, config.apiKey),
      lookupField: config.cruxApiKey ? createCruxLookup(config.cruxApiKey, store) : undefined,
      dailyBudget: config.dailyBudget,
      onCacheWriteFailure: () => console.warn(JSON.stringify({ event: "sitepulse.audit.cache_write_failed" })),
    }), (request) => auditClientKey(request.headers, config.token, process.env.VERCEL === "1"))
  : auditHandler(null, () => "");
