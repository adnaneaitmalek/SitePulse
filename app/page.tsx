import { connection } from "next/server";
import { AddressForm } from "./address-form";
import { auditConfig } from "./lib/audits/config";
import { SiteHeader } from "./site-header";

export default async function Home({ searchParams }: { searchParams: Promise<{ edit?: string | string[] }> }) {
  await connection();
  const { edit } = await searchParams;
  return (
    <>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="frame">
        <section className="hero" aria-labelledby="home-title">
          <h1 id="home-title">See how fast your <span>page really is.</span></h1>
          <p>Run a Lighthouse test on any public page. See how it loads for real Chrome visitors when their data is available.</p>
          <AddressForm live={auditConfig() !== null} editId={typeof edit === "string" ? edit : ""} />
        </section>
      </main>
    </>
  );
}
