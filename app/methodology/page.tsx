import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "../ui-icon";
import { SiteHeader } from "../site-header";

export const metadata: Metadata = { title: "How it works" };

export default function Methodology() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame">
        <article className="editorial">
          <Link className="back-link" href="/"><Icon name="back" /> New analysis</Link>
          <h1>How it works</h1>
          <p className="intro">A lab test helps diagnose a page. Visitor data shows how that page behaved for real Chrome users.</p>
          <section>
            <h2>Lab test</h2>
            <p>Lighthouse runs under controlled conditions for a selected device. It reports separate scores for performance, accessibility, best practices, and SEO. Scores can vary between runs. Automated checks cover only part of accessibility and SEO.</p>
            <a href="https://developer.chrome.com/docs/lighthouse/overview">About Lighthouse <Icon name="external" /></a>
          </section>
          <section id="visitor-data">
            <h2>Visitor data</h2>
            <p>The Chrome UX Report summarizes eligible Chrome visits over a rolling 28-day collection window. Each value is the 75th percentile for phones or desktop devices. When page data is missing, SitePulse checks for clearly labeled whole-site data for the same device.</p>
            <p>SitePulse gives an overall Core Web Vitals assessment when all three metrics are available. The targets are 2,500 ms for main content load, 200 ms for interaction response, and 0.10 for layout shift, which has no unit.</p>
            <a href="https://developer.chrome.com/docs/crux">About the Chrome UX Report <Icon name="external" /></a>
          </section>
        </article>
      </main>
    </>
  );
}
