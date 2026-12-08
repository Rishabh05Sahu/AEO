import { BlockList, isIP } from "node:net";

/**
 * Destinations that outbound fetches of customer-supplied URLs must never reach:
 * loopback, private, link-local (cloud metadata), carrier-grade NAT, multicast and reserved ranges.
 */
const blocked = new BlockList();

const IPV4_BLOCKED: [string, number][] = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
];

const IPV6_BLOCKED: [string, number][] = [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
];

for (const [network, prefix] of IPV4_BLOCKED) blocked.addSubnet(network, prefix, "ipv4");
for (const [network, prefix] of IPV6_BLOCKED) blocked.addSubnet(network, prefix, "ipv6");

const IPV4_MAPPED_PREFIX = "::ffff:";

export function isBlockedAddress(address: string): boolean {
  const lower = address.toLowerCase();
  if (lower.startsWith(IPV4_MAPPED_PREFIX) && isIP(lower.slice(IPV4_MAPPED_PREFIX.length)) === 4) {
    return isBlockedAddress(lower.slice(IPV4_MAPPED_PREFIX.length));
  }
  const family = isIP(lower);
  if (family === 0) return true;
  return blocked.check(lower, family === 4 ? "ipv4" : "ipv6");
}
