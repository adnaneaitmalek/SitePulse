# SitePulse

SitePulse is a website audit tool for turning Lighthouse results into practical next steps. The landing page checks URL formatting when the live audit service is unconfigured.

## Local development

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. With GNU Make installed, use `make install` to install dependencies, `make` or `make dev` to start development, and `make check` to run lint, type checking, and tests. Use `make build` followed by `make start` for a local production preview.

## Enable live audits

Set these server-side variables in `.env.local` before starting the app or in the chosen host’s server environment before deploying. See [the example environment file](.env.example).

- `PAGESPEED_API_KEY` is a Google Cloud API key restricted to the PageSpeed Insights API.
- `CRUX_API_KEY` is an optional, separate Google Cloud API key restricted to the Chrome UX Report API. A deployment without it can still run Lighthouse.
- `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` are the endpoint and read/write token for shared quotas, report caching, and short-lived audit leases. Use a separate database for preview and production when their quotas should be independent.
- `AUDIT_DAILY_BUDGET` sets the shared provider-call allowance per 24-hour window. The default is 100. The API also allows six requests per client per minute, using Vercel’s client header on Vercel and one shared bucket elsewhere.

`POST /api/audits` accepts JSON with `url`, `device` (`mobile` or `desktop`), and optional `fresh`. The `lab` response holds Lighthouse scores and diagnostics with the actual run timestamp. Recent query-free lab results are reusable for 15 minutes. A matching run joins in the same instance or returns HTTP 409 with Retry-After across instances. A fresh audit bypasses the lab cache and still consumes quota.

The separate `field` response contains Chrome UX Report p75 measurements and the actual rolling 28-day collection window when available. It queries the final page URL without query parameters or fragments, which CrUX aggregates together, and falls back to the whole origin only when CrUX confirms the page record is missing. The desktop lab mode uses desktop field data and mobile uses phones. Each metric preserves its unit and availability. SitePulse gives an overall Core Web Vitals assessment only when all three metrics are present. [CrUX methodology](https://developer.chrome.com/docs/crux/methodology) · [Web Vitals thresholds](https://web.dev/articles/vitals)

The field lookup has a shared six-second budget across page and origin requests and a separate shared limit of 100 queries per minute. Matching field records are cached for 24 hours by scope and device, with confirmed absences cached for one hour. Field outages, timeouts and missing coverage still leave the lab report available.

```sh
curl -X POST http://localhost:3000/api/audits \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://example.com/","device":"mobile"}'
```

The service calls Google, which performs page navigation. SitePulse never makes an HTTP request to the submitted address. DNS checks cover the requested hostname and Google's reported final hostname. Google controls intermediary redirects and its own DNS resolution. Submit public URLs without credentials or sensitive query values. The service skips shared lab caching for requested or final URLs with query parameters. Query-bearing analyses stay in page memory for up to 15 minutes and can be lost on reload. Query-free reports may use tab storage for up to 24 hours. See the v1 brief for cleanup and reconnect behavior.

Run `npm run test:browser` with Google Chrome installed to check that changing the URL or device never shows scores for the previous selection. These regression tests use controlled API responses and require no service credentials.

See the [v1 product and engineering brief](docs/sitepulse-v1.md) for the journey, design system and audit contract.
