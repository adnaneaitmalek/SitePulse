# SitePulse v1 product and engineering brief

December 9, 2026 · ADN-15

## Product

A site owner pastes one public page address and learns what needs attention and what to fix first. The first report defaults to mobile. Desktop is a separate, on-demand run. A good outcome is that a visitor can identify one evidenced action to pass to a developer, then rerun the same page and device after changes. Track validation-to-report conversion, time to a usable lab report, and upstream failure rates without collecting raw URLs in telemetry. Establish baselines before setting targets.

MVP covers one page, four automated Lighthouse categories, optional CrUX, evidence-backed fix details, and same-session reruns and comparison. Exclude accounts, scheduled monitoring, site crawling, custom grades, AI-generated advice, waterfalls, historical trend charts, regional controls, and public report links. Evaluate sharing separately under ADN-22.

## Journey and annotated responsive flow

| State | Desktop | Phone and accessibility |
| --- | --- | --- |
| Entry | The URL field leads a compact form with a labeled device control before Analyze page. Mobile is the default. | Put the URL label and field first, then a full-width action. Enter submits. Use a persistent label and visible focus. |
| URL validation | Accept a bare domain or public HTTP(S) page. Show a correction beneath the retained input, such as “Enter a public webpage, like example.com.” | Keep the field and error together. Associate error text with the input and focus the field after invalid submission. |
| Audit pending | Echo page and device above “Running a mobile test…” and keep Change URL available. After a slow wait, announce one factual update. | Keep status near the form or report heading. Announce updates politely; use indeterminate progress and honor reduced motion. |
| Audit failure | Explain the actionable cause. Edit address for invalid/unreachable input. Retry after a timeout or temporary failure. For a limit, show when retry is allowed if the server knows. | Keep the recovery action directly after the message. A failed rerun leaves the existing report readable. |
| Report | Show tested page, redirect when present, device, timestamp and cache freshness. Lead with Lighthouse categories and the best evidenced fix. A compact section index can link to fixes and the separate visitor-data section. | Keep the same reading order with stacked score rows, then fixes and visitor data. Avoid horizontal scrolling and make all values readable without hover. |
| No visitor data | Keep the lab report. Show “Not enough Chrome visitor data for this page” only for confirmed lack of coverage. If an origin record exists, label it “Whole site” and name the origin. Provider failure says “Visitor data is temporarily unavailable.” | Put the message where the visitor metrics would appear. Missing individual metrics say “Unavailable.” Keep the date range on any origin result. |
| Fix detail | Expand in place. Show what happened, why it matters, one next step, and the resources or measurements that support it. Link to documentation when relevant. | Use native expandable rows with keyboard support. Wrap resource names and show evidence below the explanation. |
| Rerun and compare | Keep report visible during rerun. Compare the same tested URL, device, Lighthouse version and comparable test conditions with both timestamps. | Stack before and after values per metric. Explain that lab results vary and a short-interval rerun may reuse the same CrUX window. |

ADN-16 exposes URL format checking, method documentation and genuine waiting, empty and recovery states. Live audit submission arrives with ADN-17.

## Report data and language

- Lab source is Google PageSpeed Insights v5 Lighthouse. Request performance, accessibility, best practices and SEO explicitly. Keep provider category scores as nullable values in [0, 1], display them rounded on a 0–100 scale, and retain the measured categories separately. Lighthouse bands are 90–100 good, 50–89 needs improvement, 0–49 poor. An absent score is unavailable. Accessibility and SEO are limited automated checks. [PSI API](https://developers.google.com/speed/docs/insights/v5/get-started) · [Lighthouse scoring](https://developer.chrome.com/docs/lighthouse/performance/performance-scoring)
- Lab values include LCP (main content load), CLS (layout movement), FCP (first content) and TBT (time the page was blocked) when supplied. Timings are milliseconds internally and CLS is unitless. Display units explicitly. Lighthouse's TBT stays a lab diagnostic separate from INP.
- Field source is the separate Chrome UX Report API. Query the validated final page for PHONE on mobile and DESKTOP on desktop. If the page record is missing, query the final origin for the same device. Treat that record as a separate scope and show its actual collection dates. Never fill individual page metrics with origin values. A provider timeout, quota error or malformed result yields an unavailable field section and preserves the lab report. [CrUX API](https://developer.chrome.com/docs/crux/api)
- Field metrics are p75 LCP, INP and CLS for the provider's rolling 28-day collection window. Good thresholds are LCP ≤ 2500 ms, INP ≤ 200 ms, CLS ≤ 0.1; poor is above 4000 ms, 500 ms and 0.25 respectively. Only show an overall Core Web Vitals pass/fail for a complete set in v1. Keep per-metric statuses available for partial sets. [Web Vitals](https://web.dev/articles/vitals)
- Normalize recommendation evidence to allowlisted, typed fields per known audit ID. Sort performance opportunities by reported time savings when comparable. Keep other categories separately prioritized with consistently ordered audits, and label potential savings as Lighthouse estimates that may overlap. Unknown audit types can stay in technical evidence without inferred advice. Render provider text as text and validate any displayed links.

## Runtime and API decision

Use one TypeScript Next.js App Router project and a Node.js Route Handler. Hosting remains undecided. On Vercel, the route assumes HTTPS for origin matching and uses the trusted Vercel client header for per-client quotas. Elsewhere it uses the request protocol and a shared client bucket until the host’s trusted identity and proxy configuration are established. A host must support the configured route duration. Use asynchronous provider calls within one bounded request. Launch the CrUX lookup once the tested final page is known. A short separate field-data budget keeps it optional. Avoid a database or job queue for the first release. Reassess with real timing and quota data if measured audit duration routinely approaches the request budget or durable job recovery becomes necessary. [Vercel function limits](https://vercel.com/docs/functions/limitations)

| Boundary | Contract |
| --- | --- |
| Request | `POST /api/audits` with `{ url, device: 'mobile' \| 'desktop', fresh?: boolean }`. JSON only, bounded input, same-origin browser calls. Response is uncached by browsers/CDNs. Keep targets out of route and share URLs. |
| Success | Versioned response with `requestId`, requested and final URL, device, and cache status. Required `lab` contains provider, Lighthouse version, run timestamp and available test conditions, categories, metric IDs/units, findings and typed evidence. Document outcome uses the Lighthouse HTTP status audit and main-document network evidence. Legacy snapshots can carry a failed HTTP status finding. In the absence of evidence, the status is unverified. `field` is a discriminated union of `available` (matched URL or origin, form factor, window, partial metrics), `no-data`, and `unavailable`. Parse provider responses at adapter boundaries. |
| Failure | Stable codes and actionable copy. Use 400 for invalid input, 409 for an active matching run, 422 for unreachable/unsafe target, 429 for caller rate limit, 502 for unusable upstream response, 503 for upstream quota/unavailability, and 504 for lab deadline exceeded. Return request ID and Retry-After when known. An incomplete lab run with usable measured categories can return a partial report with those categories only. |
| URL and secrets | Normalize with WHATWG URL. Allow public HTTP(S), standard ports and hostname only, reject credentials and internal/reserved targets, and strip fragments. Browser checks format; server repeats validation and checks DNS before provider calls. Server calls only fixed Google endpoints with provider-restricted secrets, never fetches user URLs and never follows provider HTTP redirects. PSI controls site redirects; validate its reported final URL and discard unsafe or unvalidated output. Document that inspecting the final URL cannot constrain PSI's intermediary redirects. |
| Reliability | Start with proposed budgets of 65 s for PSI and 6 s total for CrUX inside a 90 s platform cap, then tune on real observations. Use no automatic PSI retry. Keep tab double-submit prevention and bounded per-instance coalescing. Shared Redis leases prevent overlapping provider runs for the same URL and device across instances. A contested lease returns 409 with Retry-After. Only its owner can release it, and it expires after 100 seconds. Before public enablement, use a shared cache and atomic per-client and global quotas to protect provider cost across instances. Key lab by normalized URL digest, device and schema (initial TTL 15 min). Cache CrUX by scope and device (initial TTL 24 h), with shorter confirmed no-data TTL. Fresh reruns bypass lab cache but remain rate-limited. Keep previous report during a failed refresh. Reject new work when public quota enforcement is unavailable. |
| Observability and retention | Log request ID, provider, latency, outcome, cache status and device with no keys, URL contents or response bodies. Keep normalized reports in a bounded, expiring cache and comparison in browser memory. Never publish private or signed URLs. Show the audit’s provider timestamp on cache hits. |

## Visual direction

ADN-26 uses an editorial landing page and a wide, ruled report workspace. Seline informed the concise entry and WebPulse the spacing and metric hierarchy. DebugBear informed the prominent source, scope, and device labels. [Seline](https://seline.com/) · [WebPulse](https://dribbble.com/shots/27175459-WebPulse-Website-Performance-Analytics-Dashboard-UI) · [DebugBear](https://www.debugbear.com/docs/rum/real-user-monitoring)

| Element | Rule |
| --- | --- |
| Color | Paper `#F5F7F6`, white evidence surfaces, ink `#172321`, muted text `#50625E`, divider `#D8E1DE`, and action teal `#085B50`. Give semantic states written labels. |
| Type | Geist for UI and headings after comparing it with Manrope in Chrome on desktop and mobile. Use IBM Plex Mono sparingly for URL and source detail and tabular numerals wherever values align. |
| Layout | The landing and active analysis use a 43 rem column. Reports use the shared 86 rem frame with responsive gutters. The route header keeps the brand and only controls relevant to the current page. |
| Controls | Solid primary action, text links, native form and disclosures, restrained focus ring, no hover-only evidence. Use short motion only for direct feedback and honor reduced motion. |

## Audit navigation

Submitting the form creates an opaque ID. Query-free addresses and reports may use tab storage for up to 24 hours. Creating a run keeps at most five inactive records plus active requests. Expiry removes records from accessible tab storage and memory on access, on a timer, and on visibility changes, page hide, and page restore. A suspended browser can defer physical cleanup until it runs again. If storage is unavailable or full, the report can still display from memory and may be lost on reload.

If the submitted or final address has query parameters, the record stays in page memory for up to 15 minutes. A query-bearing redirect removes previously stored intent. Reports and waiting screens hide query values. Actual audit requests send the full submitted address to PageSpeed. Submit public pages and remove credentials, signed parameters, and other private information.

The analyzing route replaces itself with the report on completion. In-app Back to start retains the address and device and leaves the request running. Reopening the same input while active reuses the journey. A hard reload may interrupt delivery. For inputs retained in tab storage, Reconnect makes an explicit cache-eligible request and respects Retry-After. An active run can be joined in the same server instance or return a pending response elsewhere. A completed cacheable result can be recovered if the browser lost the response. Query-bearing results, provider failures, and failed cache writes may need a new provider call after the lease ends. There is no durable job queue or guarantee work completes after tab exit or host termination. A report link requires the originating tab.

## Recommendation evidence

ADN-19 uses the same versioned report and cache keys. New Lighthouse results include coverage per category and bounded evidence. Existing snapshots can still show guidance for known failed audit IDs and their legacy time estimate. Older reports may lack check coverage and resource examples.

The report uses named Lighthouse time estimates in the order LCP, FCP, TBT and INP. Within each metric, it sorts the larger estimates first. Legacy overall timing and byte estimates have separate priority. It never adds estimates or infers a score change. A failed document response takes precedence and its audit rows describe the tested response. Chrome visitor data remains independent of the recommendation rules.

A finding can include up to three samples across a maximum of sixteen findings per category. Supported findings are selected first after modern insights replace their legacy aliases. Technical findings can fill the remaining slots. Samples use a small allowlist of metrics and labels. Resource addresses are query-free plain text. The normalizer discards URL credentials, query strings, fragments, snippets and free-form provider details. It also suppresses sample labels and provider text that reflect query values from either the submitted or final address. Remediation links use curated official sources.

The report keeps the lab and visitor evidence separate as in [PageSpeed Insights](https://developers.google.com/speed/docs/insights/v5/about). Its expandable findings place the observation next to affected resource examples, following the resource-level drill-down in [DebugBear](https://www.debugbear.com/docs/waterfall). Evidence normalization follows the upstream [Lighthouse insight adapter](https://github.com/GoogleChrome/lighthouse/blob/main/core/audits/insights/insight-audit.js) and [detail types](https://github.com/GoogleChrome/lighthouse/blob/main/types/lhr/audit-details.d.ts).

## Delivery sequence

1. ADN-16 builds the preview-ready shell, validating URL format with no audit submission. Verify desktop and phone navigation, accessibility and the quality checks.
2. ADN-17 adds the protected PSI adapter and exercises known public URLs, malformed payloads and failure modes before enabling audits. ADN-18 adds CrUX and verifies device, scope, dates and units.
3. ADN-19 renders evidence-first reports. ADN-20 verifies the full journey and accessibility in Chrome. ADN-21 adds same-session reruns and compatible comparison.
4. ADN-22 separately assesses sharing, retention and privacy. ADN-23 gates public release on an independent review and a verified live report.
