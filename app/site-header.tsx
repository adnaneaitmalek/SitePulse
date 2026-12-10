import Link from "next/link";
import { Icon } from "./ui-icon";

export function SiteHeader({ reportUrl }: { reportUrl?: string }) {
  return (
    <header className="site-header">
      <div className="frame header-row">
        <Link href="/" className="wordmark" aria-label="SitePulse home">
          <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          SitePulse
        </Link>
        {reportUrl && <span className="header-context">{new URL(reportUrl).hostname}</span>}
        <nav aria-label="Main">
          {reportUrl
            ? <Link href="/" className="nav-link new-analysis"><Icon name="plus" /> New analysis</Link>
            : <Link href="/methodology" className="nav-link">About the data</Link>}
        </nav>
      </div>
    </header>
  );
}
