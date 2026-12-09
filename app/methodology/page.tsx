import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "How it works" };

export default function Methodology() {
  return (
    <article className="editorial">
      <Link className="back-link" href="/">← Back to URL check</Link>
      <h1>How it works</h1>
      <p className="intro">A lab test helps diagnose a page. Visitor data shows how that page behaved for real Chrome users.</p>
      <section>
        <h2>Lab test</h2>
        <p>Lighthouse runs under controlled conditions for a selected device. It reports separate scores for performance, accessibility, best practices, and SEO. Scores can vary between runs. Automated checks cover only part of accessibility and SEO.</p>
        <a href="https://developer.chrome.com/docs/lighthouse/overview">About Lighthouse ↗</a>
      </section>
      <section id="visitor-data">
        <h2>Visitor data</h2>
        <p>The Chrome UX Report summarizes eligible Chrome visits over a rolling 28-day period. Where page-level data is unavailable, the report can show clearly labeled whole-site data. Some pages have too few visits to show any results.</p>
        <a href="https://developer.chrome.com/docs/crux">About the Chrome UX Report ↗</a>
      </section>
    </article>
  );
}
