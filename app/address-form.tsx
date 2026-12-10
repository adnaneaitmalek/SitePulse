"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { createJourney, useJourney } from "./lib/audit-journey";
import type { Device } from "./lib/audits/contract";
import { checkPageAddress, MAX_ADDRESS_LENGTH } from "./lib/page-address";

export function AddressForm({ live, editId }: { live: boolean; editId: string }) {
  const previous = useJourney(editId);
  if (editId && previous === undefined) return <p className="form-help" role="status">Loading address…</p>;
  return <LaunchForm key={editId} live={live} initialUrl={previous?.url} initialDevice={previous?.device} />;
}

function LaunchForm({ live, initialUrl = "", initialDevice = "mobile" }: {
  live: boolean;
  initialUrl?: string;
  initialDevice?: Device;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState(initialUrl);
  const [device, setDevice] = useState(initialDevice);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [submitted, startNavigation] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitted) return;
    const checked = checkPageAddress(address);
    if (checked.status === "invalid") {
      setFeedback({ error: true, text: checked.message });
      input.current?.focus();
      return;
    }
    if (!live) {
      setFeedback({ error: false, text: "Address format looks good." });
      return;
    }
    try {
      const id = createJourney(checked.url, device);
      startNavigation(() => router.push(`/analyzing/${id}`));
    } catch {
      setFeedback({ error: false, text: "SitePulse couldn’t save this analysis. Enable browser storage and try again." });
    }
  }

  return (
    <form className="address-form" onSubmit={submit} noValidate>
      <label className="address-label" htmlFor="address">Webpage address</label>
      <div className="form-row">
        <input id="address" name="address" type="text" inputMode="url" autoComplete="url"
          autoCapitalize="none" spellCheck={false} value={address}
          onChange={(event) => { setAddress(event.target.value); setFeedback(undefined); }}
          required maxLength={MAX_ADDRESS_LENGTH} placeholder="example.com" ref={input}
          readOnly={submitted} aria-invalid={feedback?.error || undefined} aria-describedby="address-feedback" />
        <button className="action" type="submit" disabled={submitted}>
          {live ? "Analyze page" : "Check address"} <span aria-hidden="true">→</span>
        </button>
      </div>
      <div id="address-feedback" className="form-feedback" role="status" aria-atomic="true">
        {feedback && <p className={feedback.error ? "form-error" : undefined}>{feedback.text}</p>}
      </div>
      {live ? (
        <div className="device-choice">
          <label htmlFor="device">Test device</label>
          <select id="device" value={device} disabled={submitted}
            onChange={(event) => setDevice(event.target.value === "desktop" ? "desktop" : "mobile")}>
            <option value="mobile">Mobile</option>
            <option value="desktop">Desktop</option>
          </select>
        </div>
      ) : <p className="form-help">Audit service unavailable. You can still check the address format.</p>}
    </form>
  );
}
