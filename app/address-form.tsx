"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent } from "react";
import { validateAddress } from "./address-action";
import { FieldSummary } from "./field-summary";
import { LabSummary } from "./lab-summary";
import type { AuditFailure, AuditReport, Device } from "./lib/audits/contract";
import { MAX_ADDRESS_LENGTH, type AddressCheck } from "./lib/page-address";

type CheckResult = AddressCheck | { status: "error"; message: string } | { status: "audit"; report: AuditReport };
type FormResult = { address: string; device: Device; result: CheckResult } | null;

export function AddressForm({ live }: { live: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState("");
  const [deviceChoice, setDeviceChoice] = useState<Device>("mobile");
  const [lastCheck, submit, pending] = useActionState(
    async (_previous: FormResult, data: FormData): Promise<FormResult> => {
      const submitted = String(data.get("address") ?? "");
      const device: Device = data.get("device") === "desktop" ? "desktop" : "mobile";
      const submission = { address: submitted, device };
      try {
        if (live) {
          const response = await fetch("/api/audits", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ url: submitted, device }),
          });
          if (response.ok) {
            const report: AuditReport = await response.json();
            return { ...submission, result: { status: "audit", report } };
          }
          const { error } = await response.json() as AuditFailure;
          const invalid = response.status === 400 || response.status === 422;
          if (invalid) input.current?.focus();
          return {
            ...submission,
            result: { status: invalid ? "invalid" : "error", message: error.message },
          };
        }
        const validation = await validateAddress(submitted);
        if (validation.status === "invalid") input.current?.focus();
        return { ...submission, result: validation };
      } catch {
        return {
          ...submission,
          result: {
            status: "error",
            message: live ? "The audit didn’t finish. Try again." : "The address check didn’t finish. Try again.",
          },
        };
      }
    },
    null,
  );
  const result = !pending && lastCheck?.address === address && lastCheck.device === deviceChoice
    ? lastCheck.result
    : null;
  const invalid = result?.status === "invalid";

  function submitForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => submit(data));
  }

  return (
    <>
      <form onSubmit={submitForm} className="address-form" noValidate>
        <label htmlFor="address">Webpage address</label>
        <div className="form-row">
          <input
            id="address"
            name="address"
            type="text"
            inputMode="url"
            autoComplete="url"
            autoCapitalize="none"
            spellCheck={false}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            required
            readOnly={pending}
            maxLength={MAX_ADDRESS_LENGTH}
            placeholder="example.com"
            ref={input}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "address-message address-help" : "address-help"}
          />
          <button className="action" type="submit" disabled={pending}>
            {live ? (pending ? "Running…" : "Run audit") : (pending ? "Checking…" : "Check URL")} <span aria-hidden="true">→</span>
          </button>
        </div>
        <div id="address-message" className="form-result" role="status" aria-atomic="true">
          {pending && <p>{live ? "Running a Lighthouse lab test…" : "Checking the address format…"}</p>}
          {invalid && <p className="form-error">{result.message}</p>}
          {result?.status === "valid" && (
            <p><strong>Address format looks good.</strong> <span className="checked-url">{result.url}</span></p>
          )}
          {result?.status === "error" && (
            <p className="form-error">{result.message}</p>
          )}
          {result?.status === "audit" && <p>Lighthouse results are ready below.</p>}
        </div>
        {live && (
          <div className="device-choice">
            <label htmlFor="device">Test device</label>
            <select
              id="device"
              name="device"
              disabled={pending}
              value={deviceChoice}
              onChange={(event) => setDeviceChoice(event.target.value === "desktop" ? "desktop" : "mobile")}
            >
              <option value="mobile">Mobile</option>
              <option value="desktop">Desktop</option>
            </select>
          </div>
        )}
        <p id="address-help" className="form-help">
          {live ? "Use a public webpage address without private information." : "This preview checks URL format only."}
        </p>
      </form>
      {result?.status === "audit" && (
        <div className="audit-summary">
          <LabSummary report={result.report} />
          <FieldSummary field={result.report.field} />
        </div>
      )}
    </>
  );
}
