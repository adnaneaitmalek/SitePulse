import { AddressForm } from "./address-form";

export default function Home() {
  return (
    <>
      <section className="hero" aria-labelledby="home-title">
        <div className="hero-copy">
          <h1 id="home-title">How healthy is <em>your website?</em></h1>
          <p>See how a page loads, what visitors experience, and which fixes deserve your attention first.</p>
          <AddressForm />
        </div>
        <aside className="method-panel" aria-labelledby="method-title">
          <div className="method-heading">
            <span className="panel-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            <h2 id="method-title">How we measure</h2>
          </div>
          <dl>
            <div>
              <dt><span aria-hidden="true">↳</span> Lab test <small>Lighthouse</small></dt>
              <dd>A test run checks how the page loads and flags issues you can fix.</dd>
            </div>
            <div>
              <dt><span aria-hidden="true">↳</span> Visitor data <small>Chrome UX Report</small></dt>
              <dd>Shows what Chrome visitors experienced over 28 days, where data is available.</dd>
            </div>
          </dl>
        </aside>
      </section>

      <section className="coverage" aria-labelledby="coverage-title">
        <h2 id="coverage-title">What a report covers</h2>
        <dl>
          <div><dt>Performance</dt><dd>How quickly the page loads and responds.</dd></div>
          <div><dt>Accessibility</dt><dd>Common barriers detected by automated checks.</dd></div>
          <div><dt>Best practices</dt><dd>Common browser and page setup issues.</dd></div>
          <div><dt>SEO</dt><dd>Basic checks that help search engines read the page.</dd></div>
        </dl>
      </section>
    </>
  );
}
