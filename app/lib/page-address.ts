export type AddressCheck =
  | { status: "valid"; url: string }
  | { status: "invalid"; message: string };

export const MAX_ADDRESS_LENGTH = 2048;

export function checkPageAddress(value: string): AddressCheck {
  const address = value.trim();
  if (!address) {
    return { status: "invalid", message: "Enter a webpage address to continue." };
  }

  const invalid: AddressCheck = {
    status: "invalid",
    message: "Enter a public webpage address, like example.com or https://example.com/about.",
  };
  if (address.length > MAX_ADDRESS_LENGTH || /[\s\\]/u.test(address)) return invalid;

  const hasProtocol = /^[a-z][a-z\d+.-]*:\/\//i.test(address);
  const url = URL.parse(hasProtocol ? address : `https://${address}`);
  if (
    !url ||
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    url.username ||
    url.password ||
    url.port
  ) {
    return invalid;
  }

  const hostname = url.hostname.replace(/\.$/, "");
  const labels = hostname.split(".");
  const suffix = labels.at(-1) ?? "";
  if (
    labels.length < 2 ||
    hostname.length > 253 ||
    !/[a-z]/i.test(suffix) ||
    ["localhost", "local", "internal", "test", "invalid", "example", "onion", "arpa"].includes(suffix) ||
    labels.some((label) => !/^[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?$/i.test(label))
  ) {
    return invalid;
  }

  url.hostname = hostname;
  url.hash = "";
  return { status: "valid", url: url.href };
}

export function hasPageQuery(address: string) {
  return Boolean(URL.parse(address)?.search);
}

export function displayPageAddress(address: string) {
  const url = URL.parse(address);
  if (!url) return address;
  if (!url.search) return url.href;
  url.search = "";
  return url.href + " (query hidden)";
}
