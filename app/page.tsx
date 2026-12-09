import { connection } from "next/server";
import { AddressForm } from "./address-form";
import { auditConfig } from "./lib/audits/config";

export default async function Home() {
  await connection();
  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <h1 id="home-title">Know what to fix <span>on your website.</span></h1>
          <p>See how a page loads, where visitors may struggle, and what you can improve.</p>
        </div>
        <AddressForm live={auditConfig() !== null} />
      </section>

      <div className="report-overview">
        <section className="report-benefits" aria-labelledby="report-title">
          <h2 id="report-title">What you’ll learn from a report</h2>
          <dl>
            <div>
              <dt>How the page holds up</dt>
              <dd>See how quickly it loads and where automated checks flag accessibility, browser setup, or search issues.</dd>
            </div>
            <div>
              <dt>What to tackle first</dt>
              <dd>See why an issue matters and get a concrete next step backed by evidence from the test.</dd>
            </div>
          </dl>
        </section>

        <aside className="method-panel" aria-labelledby="method-title">
          <h2 id="method-title">Where the data comes from</h2>
          <dl>
            <div>
              <dt>Lighthouse lab test</dt>
              <dd>A controlled run that checks how a page loads.</dd>
            </div>
            <div>
              <dt>Chrome visitor data</dt>
              <dd>Real visits over 28 days, when enough data is available.</dd>
            </div>
          </dl>
        </aside>
      </div>
    </>
  );
}
