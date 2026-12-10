import { SiteHeader } from "./site-header";

export default function Loading() {
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame">
        <p className="route-status" role="status">Loading page…</p>
      </main>
    </>
  );
}
