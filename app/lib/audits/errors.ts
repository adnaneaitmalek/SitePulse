const errors = {
  INVALID_REQUEST: [400, "Enter a public HTTP or HTTPS webpage and choose mobile or desktop."],
  CROSS_ORIGIN: [403, "Open SitePulse to run an audit."],
  UNSAFE_TARGET: [422, "Use a public webpage. Private or internal addresses cannot be tested."],
  UNSAFE_REDIRECT: [422, "The page redirected to an address we cannot test."],
  TARGET_UNREACHABLE: [422, "We couldn’t reach this page. Check the address and try again."],
  RATE_LIMITED: [429, "Too many checks from your connection. Try again shortly."],
  PROVIDER_BAD_RESPONSE: [502, "Google didn’t return a usable report. Try again."],
  PROVIDER_QUOTA: [503, "Google’s audit quota is temporarily unavailable. Try again later."],
  AUDIT_PENDING: [409, "A matching audit is still running. Reconnect shortly to check for its result."],
  AUDIT_CAPACITY: [503, "SitePulse has reached its audit capacity. Try again later."],
  AUDIT_UNAVAILABLE: [503, "Live audits are temporarily unavailable. Try again later."],
  PROVIDER_TIMEOUT: [504, "The audit took too long. Try again in a moment."],
} as const;

export class AuditError extends Error {
  readonly status: number;
  readonly code: keyof typeof errors;
  readonly retryAfter?: number;

  constructor(code: keyof typeof errors, retryAfter?: number) {
    const [status, message] = errors[code];
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}
