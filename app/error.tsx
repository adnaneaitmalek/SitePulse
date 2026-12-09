"use client";

import Link from "next/link";

export default function RouteError({ reset }: { reset: () => void }) {
  return (
    <section className="editorial">
      <h1>This page didn’t load</h1>
      <p className="intro">Try loading it again or return to the URL check.</p>
      <div className="recovery">
        <button className="action" onClick={reset}>Try again</button>
        <Link href="/">Back to URL check</Link>
      </div>
    </section>
  );
}
