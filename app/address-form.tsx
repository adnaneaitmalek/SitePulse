"use client";

import { useActionState, useRef, useState } from "react";
import { validateAddress } from "./address-action";
import { MAX_ADDRESS_LENGTH, type AddressCheck } from "./lib/page-address";

type FormResult = { address: string; result: AddressCheck | { status: "error" } } | null;

export function AddressForm() {
  const input = useRef<HTMLInputElement>(null);
  const [address, setAddress] = useState("");
  const [lastCheck, submit, pending] = useActionState(
    async (_previous: FormResult, data: FormData): Promise<FormResult> => {
      const submitted = String(data.get("address") ?? "");
      try {
        const validation = await validateAddress(submitted);
        if (validation.status === "invalid") input.current?.focus();
        return { address: submitted, result: validation };
      } catch {
        return { address: submitted, result: { status: "error" } };
      }
    },
    null,
  );
  const result = lastCheck?.address === address ? lastCheck.result : null;
  const invalid = !pending && result?.status === "invalid";

  return (
    <form action={submit} className="address-form" noValidate>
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
          {pending ? "Checking…" : "Check URL"} <span aria-hidden="true">→</span>
        </button>
      </div>
      <div id="address-message" className="form-result" role="status" aria-atomic="true">
        {pending && <p>Checking the address format…</p>}
        {invalid && <p className="form-error">{result.message}</p>}
        {!pending && result?.status === "valid" && (
          <p><strong>Address format looks good.</strong> <span className="checked-url">{result.url}</span></p>
        )}
        {!pending && result?.status === "error" && (
          <p className="form-error">The address check didn’t finish. Try again.</p>
        )}
      </div>
      <p id="address-help" className="form-help">This preview checks URL format. Live audits are unavailable.</p>
    </form>
  );
}
