import net from 'net';
import type { Request } from 'express';

/** Caller address. req.ip honours X-Forwarded-For only from trusted proxies (TRUST_PROXY). */
export function clientIp(req: Request): string {
  return (req.ip || req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

const WILDCARD = /^(\d{1,3}|\*)(\.(\d{1,3}|\*)){3}$/;

/** An address, a CIDR range (IPv4 or IPv6) or an IPv4 pattern such as 192.168.1.* */
export function isValidIpPattern(p: string): boolean {
  if (p.includes('/')) {
    const [range, bits, extra] = p.split('/');
    const v = net.isIP(range);
    return !!v && extra === undefined && /^\d{1,3}$/.test(bits) && Number(bits) <= (v === 6 ? 128 : 32);
  }
  if (p.includes('*')) return WILDCARD.test(p) && p.split('.').every((o) => o === '*' || Number(o) <= 255);
  return net.isIP(p) !== 0;
}

export function ipInList(ip: string, patterns: string[]): boolean {
  const version = net.isIP(ip);
  if (!version) return false;
  const family = version === 6 ? 'ipv6' : 'ipv4';
  return patterns.some((p) => {
    if (!isValidIpPattern(p)) return false;
    if (p.includes('*')) {
      const octets = ip.split('.');
      return version === 4 && p.split('.').every((o, i) => o === '*' || Number(o) === Number(octets[i]));
    }
    const [range, bits] = p.split('/');
    if (net.isIP(range) !== version) return false;
    const list = new net.BlockList();
    list.addSubnet(range, bits === undefined ? (version === 6 ? 128 : 32) : Number(bits), family);
    return list.check(ip, family);
  });
}
