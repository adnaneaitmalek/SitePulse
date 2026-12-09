import assert from "node:assert/strict";
import { test } from "node:test";
import { checkPageAddress, MAX_ADDRESS_LENGTH } from "../app/lib/page-address.ts";

test("accepts a domain and normalizes a full URL", () => {
  assert.deepEqual(checkPageAddress(" example.com "), {
    status: "valid",
    url: "https://example.com/",
  });
  assert.deepEqual(checkPageAddress("http://EXAMPLE.COM:80/about?lang=en#team"), {
    status: "valid",
    url: "http://example.com/about?lang=en",
  });
  assert.deepEqual(checkPageAddress("https://bücher.de"), {
    status: "valid",
    url: "https://xn--bcher-kva.de/",
  });
});

test("rejects invalid or unsupported addresses", () => {
  for (const value of [
    "",
    "not a url",
    "https://bad-.com",
    "file:///example.com",
    "https://localhost",
    "http://127.0.0.1",
    "http://[::1]",
    "https://service.internal",
    "https://user:secret@example.com",
    "http://example.com:8080",
    "https://example.com\\folder",
    `https://example.com/${"a".repeat(MAX_ADDRESS_LENGTH)}`,
  ]) {
    assert.equal(checkPageAddress(value).status, "invalid", value);
  }
});
