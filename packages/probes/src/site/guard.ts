import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
/**
 * Keeps the checks off private networks. A submitted address is chosen by the submitter, and the worker runs inside an AWS account:
 * without this, "https://169.254.169.254/..." would read the instance metadata service, and a name that resolves to 10.x would reach
 * internal hosts. Every request the browser makes is checked, not only the first one, and names are resolved before the check.
 */
const V4_BLOCKED: [number, number][] = [
  [0x00000000, 8], [0x0a000000, 8], [0x64400000, 10], [0x7f000000, 8], [0xa9fe0000, 16], [0xac100000, 12], [0xc0000000, 24],
  [0xc0000200, 24], [0xc0a80000, 16], [0xc6120000, 15], [0xc6336400, 24], [0xcb007100, 24], [0xe0000000, 4], [0xf0000000, 4],
];
function v4(ip: string): number { return ip.split(".").reduce((a, o) => (a << 8) + Number(o), 0) >>> 0; }
export function isPrivateAddress(ip: string): boolean {
  if (isIP(ip) === 4) { const n = v4(ip); return V4_BLOCKED.some(([base, bits]) => (n >>> (32 - bits)) === (base >>> (32 - bits))); }
  if (isIP(ip) === 6) {
    const s = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(s);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return s === "::" || s === "::1" || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || /^ff/.test(s) || s.startsWith("64:ff9b:") || s.startsWith("2001:db8");
  }
  return true;
}
export class BlockedAddressError extends Error {}
const cache = new Map<string, Promise<boolean>>();
/** True when the host resolves only to public addresses. Cached per host for the life of the process. */
export function hostIsPublic(host: string, resolve: (h: string) => Promise<{ address: string }[]> = (h) => lookup(h, { all: true })): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")) return Promise.resolve(false);
  if (isIP(h)) return Promise.resolve(!isPrivateAddress(h));
  let p = cache.get(h);
  if (!p) { p = resolve(h).then((r) => r.length > 0 && r.every((a) => !isPrivateAddress(a.address)), () => false); cache.set(h, p); }
  return p;
}
/** Parses and checks an address a submission gave: http or https, a public host, the default ports or 8080/8443. */
export async function checkPublicUrl(raw: string, resolve?: (h: string) => Promise<{ address: string }[]>): Promise<URL> {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new BlockedAddressError("This is not a web address."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new BlockedAddressError("Only http and https addresses are checked.");
  if (u.username || u.password) throw new BlockedAddressError("Addresses with a user name or password are not checked.");
  if (u.port && !["80", "443", "8080", "8443"].includes(u.port)) throw new BlockedAddressError(`Port ${u.port} is not checked.`);
  if (!(await hostIsPublic(u.hostname, resolve))) throw new BlockedAddressError("The address points to a private or local network, so it is not visited.");
  return u;
}
