import Link from "next/link";

export function SiteHeader({ reportUrl }: { reportUrl?: string }) {
  return (
    <header className="site-header">
      <div className="frame header-row">
        <Link href="/" className="wordmark" aria-label="SitePulse home">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          SitePulse
        </Link>
        {reportUrl && <span className="header-context" title={reportUrl}>{new URL(reportUrl).hostname}</span>}
        <nav aria-label="Main">
          {reportUrl
            ? <Link href="/" className="nav-link new-analysis"><span aria-hidden="true">+</span> New analysis</Link>
            : <Link href="/methodology" className="nav-link">About the data <span aria-hidden="true">↗</span></Link>}
        </nav>
      </div>
    </header>
  );
}
