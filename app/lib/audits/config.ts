import "server-only";

export function auditConfig() {
  const apiKey = process.env.PAGESPEED_API_KEY?.trim();
  const endpoint = URL.parse(process.env.UPSTASH_REDIS_REST_URL ?? "");
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!apiKey || !token || !endpoint || endpoint.protocol !== "https:" ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      endpoint.port || endpoint.pathname !== "/") return null;

  const dailyBudget = Number(process.env.AUDIT_DAILY_BUDGET ?? "100");
  if (!Number.isSafeInteger(dailyBudget) || dailyBudget < 1) return null;
  return { apiKey, endpoint, token, dailyBudget, cruxApiKey: process.env.CRUX_API_KEY?.trim() || undefined };
}
