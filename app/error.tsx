"use client";

import Link from "next/link";
import { SiteHeader } from "./site-header";

export default function RouteError({ reset }: { reset: () => void }) {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame">
        <section className="editorial">
            <h1>This page didn’t load</h1>
            <p className="intro">Try loading it again or start a new analysis.</p>
            <div className="recovery">
              <button className="action" onClick={reset}>Try again</button>
              <Link href="/">New analysis</Link>
            </div>
        </section>
      </main>
    </>
  );
}
