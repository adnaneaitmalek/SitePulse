import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "@fontsource-variable/instrument-sans";
import "@fontsource/ibm-plex-mono/400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "SitePulse — Website performance, explained", template: "%s | SitePulse" },
  description: "Understand how a webpage performs and what to look at first.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main">Skip to content</a>
        <header className="site-header frame">
          <Link href="/" className="wordmark" aria-label="SitePulse home">
            <span className="brand-mark" aria-hidden="true"><i /><i /><i /><i /></span>
            SitePulse<span className="wordmark-period" aria-hidden="true">.</span>
          </Link>
          <nav aria-label="Main">
            <Link className="nav-link" href="/methodology">How it works <span aria-hidden="true">→</span></Link>
          </nav>
        </header>
        <main id="main" tabIndex={-1} className="frame">{children}</main>
        <footer className="site-footer frame">
          <span>SitePulse</span>
          <Link href="/methodology#visitor-data">About the data <span aria-hidden="true">→</span></Link>
        </footer>
      </body>
    </html>
  );
}
