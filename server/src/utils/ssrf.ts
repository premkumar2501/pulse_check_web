import { lookup } from "node:dns/promises";
import type { LookupAddress } from "node:dns";
import { isIP } from "node:net";
import { HttpError } from "./httpError.js";

const blockedIpv4Ranges: ReadonlyArray<readonly [string, number]> = [
  ["127.0.0.0", 8],
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["169.254.0.0", 16],
  ["0.0.0.0", 8],
  ["100.64.0.0", 10],
];

function ipv4ToInteger(address: string): number | undefined {
  const octets = address.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return undefined;
  }

  const [first, second, third, fourth] = octets;
  if (
    first === undefined ||
    second === undefined ||
    third === undefined ||
    fourth === undefined
  ) {
    return undefined;
  }

  return (
    ((first << 24) | (second << 16) | (third << 8) | fourth) >>> 0
  );
}

function isInIpv4Range(address: string, network: string, prefix: number): boolean {
  const addressInteger = ipv4ToInteger(address);
  const networkInteger = ipv4ToInteger(network);
  if (addressInteger === undefined || networkInteger === undefined) return false;

  const mask = (0xffffffff << (32 - prefix)) >>> 0;
  return ((addressInteger & mask) >>> 0) === ((networkInteger & mask) >>> 0);
}

function isBlockedIpv4(address: string): boolean {
  return blockedIpv4Ranges.some(([network, prefix]) =>
    isInIpv4Range(address, network, prefix),
  );
}

function ipv6ToBytes(address: string): number[] | undefined {
  const unscopedAddress = address.split("%")[0] ?? address;
  let normalized = unscopedAddress;

  if (normalized.includes(".")) {
    const lastColon = normalized.lastIndexOf(":");
    const ipv4 = normalized.slice(lastColon + 1);
    const integer = ipv4ToInteger(ipv4);
    if (integer === undefined) return undefined;
    const high = ((integer >>> 16) & 0xffff).toString(16);
    const low = (integer & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const halves = normalized.split("::");
  if (halves.length > 2) return undefined;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missingGroups = 8 - left.length - right.length;
  if ((halves.length === 1 && missingGroups !== 0) || missingGroups < 0) {
    return undefined;
  }

  const groups = [
    ...left,
    ...Array.from({ length: missingGroups }, () => "0"),
    ...right,
  ];
  if (groups.length !== 8) return undefined;

  const bytes: number[] = [];
  for (const group of groups) {
    const value = Number.parseInt(group, 16);
    if (!Number.isInteger(value) || value < 0 || value > 0xffff) return undefined;
    bytes.push((value >>> 8) & 0xff, value & 0xff);
  }
  return bytes;
}

function isBlockedIpv6(address: string): boolean {
  const bytes = ipv6ToBytes(address);
  if (!bytes) return false;

  const isLoopback =
    bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1;
  const isUniqueLocal = ((bytes[0] ?? 0) & 0xfe) === 0xfc;
  const isLinkLocal = bytes[0] === 0xfe && bytes[1] === 0x80;
  const isIpv4Mapped =
    bytes.slice(0, 10).every((byte) => byte === 0) &&
    bytes[10] === 0xff &&
    bytes[11] === 0xff;

  if (isIpv4Mapped) {
    return isBlockedIpv4(bytes.slice(12).join("."));
  }

  return isLoopback || isUniqueLocal || isLinkLocal;
}

function isBlockedAddress(address: string): boolean {
  const family = isIP(address.split("%")[0] ?? address);
  if (family === 4) return isBlockedIpv4(address);
  if (family === 6) return isBlockedIpv6(address);
  return true;
}

/** Validates a public HTTP(S) target and returns the same DNS results it checked. */
export async function assertSafeUrl(rawUrl: string): Promise<LookupAddress[]> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw new HttpError(400, "The monitor URL is invalid.");
  }

  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new HttpError(400, "Monitor URLs must use HTTP or HTTPS.");
  }

  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
  if (
    !hostname ||
    hostname === "localhost" ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal")
  ) {
    throw new HttpError(400, "The monitor URL host is not allowed.");
  }

  if (isIP(hostname) !== 0) {
    throw new HttpError(400, "Monitor URLs cannot use IP address literals.");
  }

  let addresses: LookupAddress[];
  try {
    addresses = await lookup(hostname, { all: true });
  } catch {
    throw new HttpError(400, "The monitor URL hostname could not be resolved.");
  }

  if (addresses.length === 0 || addresses.some(({ address }) => isBlockedAddress(address))) {
    throw new HttpError(400, "The monitor URL resolves to a restricted address.");
  }

  // Returning these checked answers lets callers pin a socket to one of them, avoiding a second DNS lookup and rebinding window.
  return addresses;
}
