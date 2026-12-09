import { Resolver } from "node:dns/promises";
import { BlockList, isIP } from "node:net";
import { checkPageAddress } from "../page-address.ts";
import { AuditError } from "./errors.ts";

const deniedV4 = new BlockList();
const deniedV6 = new BlockList();
const globalV6 = new BlockList();

for (const [network, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 3],
] as const) {
  deniedV4.addSubnet(network, prefix);
}

globalV6.addSubnet("2000::", 3, "ipv6");
for (const [network, prefix] of [
  ["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20],
] as const) {
  deniedV6.addSubnet(network, prefix, "ipv6");
}

export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !deniedV4.check(address);
  return family === 6 && globalV6.check(address, "ipv6") && !deniedV6.check(address, "ipv6");
}

type ResolveAddresses = (hostname: string) => Promise<string[]>;

async function resolveAddresses(hostname: string): Promise<string[]> {
  const resolver = new Resolver({ timeout: 1500, tries: 1 });
  const results = await Promise.allSettled([
    resolver.resolve4(hostname),
    resolver.resolve6(hostname),
  ]);
  const addresses: string[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      addresses.push(...result.value);
    } else {
      const code = (result.reason as NodeJS.ErrnoException | undefined)?.code;
      if (code !== "ENODATA" && code !== "ENOTFOUND") throw new AuditError("TARGET_UNREACHABLE");
    }
  }
  return addresses;
}

export async function validatePublicTarget(
  address: string,
  redirect = false,
  resolve: ResolveAddresses = resolveAddresses,
): Promise<string> {
  const error = redirect ? "UNSAFE_REDIRECT" : "UNSAFE_TARGET";
  if (redirect && !/^https?:\/\/[^/]/i.test(address)) throw new AuditError(error);

  const checked = checkPageAddress(address);
  if (checked.status === "invalid") throw new AuditError(error);
  const hostname = new URL(checked.url).hostname;
  let addresses: string[];
  try {
    addresses = await resolve(hostname);
  } catch {
    throw new AuditError(redirect ? "UNSAFE_REDIRECT" : "TARGET_UNREACHABLE");
  }
  if (!addresses.length) throw new AuditError(redirect ? "UNSAFE_REDIRECT" : "TARGET_UNREACHABLE");
  if (addresses.some((value) => !isPublicAddress(value))) throw new AuditError(error);
  return checked.url;
}
