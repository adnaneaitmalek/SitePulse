import Link from "next/link";
import { SiteHeader } from "./site-header";

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame">
        <section className="editorial">
            <h1>Page not found</h1>
            <p className="intro">This address doesn’t match a SitePulse page.</p>
            <Link className="back-link" href="/">← New analysis</Link>
        </section>
      </main>
    </>
  );
}
