"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { Icon } from "./ui-icon";
import { createJourney, useJourney } from "./lib/audit-journey";
import type { Device } from "./lib/audits/contract";
import { checkPageAddress, MAX_ADDRESS_LENGTH } from "./lib/page-address";

export function AddressForm({ live, editId }: { live: boolean; editId: string }) {
  const previous = useJourney(editId);
  if (editId && previous === undefined) return <p className="form-help" role="status">Loading address…</p>;
  return <LaunchForm key={editId} live={live} editing={Boolean(previous)}
    initialUrl={previous?.url} initialDevice={previous?.device} />;
}

function LaunchForm({ live, editing, initialUrl = "", initialDevice = "mobile" }: {
  live: boolean;
  editing: boolean;
  initialUrl?: string;
  initialDevice?: Device;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState(initialUrl);
  const [device, setDevice] = useState(initialDevice);
  const [feedback, setFeedback] = useState<{ error: boolean; text: string }>();
  const [submitted, startNavigation] = useTransition();

  useEffect(() => {
    if (editing) input.current?.focus();
  }, [editing]);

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
    const id = createJourney(checked.url, device);
    startNavigation(() => router.push(`/analyzing/${id}`));
  }

  return (
    <form className="address-form" onSubmit={submit} noValidate>
      <div className="form-panel">
        <label className="address-label" htmlFor="address">Webpage address</label>
        <div className="address-input">
          <Icon name="link" />
          <input id="address" name="address" type="text" inputMode="url" autoComplete="off"
            autoCapitalize="none" spellCheck={false} value={address}
            onChange={(event) => { setAddress(event.target.value); setFeedback(undefined); }}
            required maxLength={MAX_ADDRESS_LENGTH} placeholder="example.com" ref={input}
            readOnly={submitted} aria-invalid={feedback?.error || undefined}
            aria-describedby="address-privacy address-feedback" />
        </div>
        <div id="address-feedback" className="form-feedback" role="status" aria-atomic="true">
          {feedback && <p className={feedback.error ? "form-error" : undefined}>{feedback.text}</p>}
          {submitted && <span className="visually-hidden">Opening the analysis screen.</span>}
        </div>
        <div className="form-controls">
          {live && (
            <div className="device-choice">
              <label htmlFor="device">Test device</label>
              <div className="device-input">
                <Icon name={device} />
                <select id="device" value={device} disabled={submitted}
                  onChange={(event) => setDevice(event.target.value === "desktop" ? "desktop" : "mobile")}>
                  <option value="mobile">Mobile</option>
                  <option value="desktop">Desktop</option>
                </select>
              </div>
            </div>
          )}
          <button className="action" type="submit" disabled={submitted}>
            {submitted ? "Starting analysis…" : live ? "Analyze page" : "Check address"}
            {submitted ? <span className="action-spinner" aria-hidden="true" /> : <Icon name="forward" />}
          </button>
        </div>
      </div>
      <p id="address-privacy" className="form-help">Use a public page address without passwords, access tokens, or other private information.</p>
      {live
        ? <p className="form-help">Keep this tab open during the test. Reloading can interrupt it.</p>
        : <p className="form-help">Audit service unavailable. You can still check the address format.</p>}
    </form>
  );
}
