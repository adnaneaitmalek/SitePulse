import Link from "next/link";

export default function NotFound() {
  return (
    <section className="editorial">
      <h1>Page not found</h1>
      <p className="intro">This address doesn’t match a SitePulse page.</p>
      <Link className="back-link" href="/">← Back to URL check</Link>
    </section>
  );
}
