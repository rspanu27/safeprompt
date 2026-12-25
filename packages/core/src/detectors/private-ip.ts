import type { Detector, Finding } from '../types';

const DOTTED_QUAD = /\b(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\b/g;

/** Returns the RFC 1918 or link-local range an address belongs to, if any. */
function privateRange(octets: readonly number[]): string | null {
  const [a, b] = octets;
  if (a === undefined || b === undefined) return null;

  // Loopback is deliberately absent: 127.0.0.1 appears in every tutorial and
  // reveals nothing about anyone's infrastructure.
  if (a === 10) return '10.0.0.0/8';
  if (a === 172 && b >= 16 && b <= 31) return '172.16.0.0/12';
  if (a === 192 && b === 168) return '192.168.0.0/16';
  if (a === 169 && b === 254) return '169.254.0.0/16 link-local';
  if (a === 100 && b >= 64 && b <= 127) return '100.64.0.0/10 carrier-grade NAT';

  return null;
}

/** Unique local (fc00::/7) and link-local (fe80::/10) addresses. */
const PRIVATE_V6 =
  /(?<![\w:.])(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f])(?::[0-9a-f]{0,4}){2,7}(?![\w:])/gi;

/** Eight groups, or fewer with exactly one `::` standing in for the rest. */
function isIpv6(value: string): boolean {
  const compressed = value.split('::').length - 1;
  const groups = value.split(':').filter((g) => g.length > 0).length;
  if (value.includes(':::') || compressed > 1) return false;
  return compressed === 1 ? groups > 1 && groups < 8 : groups === 8 && !value.endsWith(':');
}

export const privateIpDetector: Detector = {
  id: 'private-ip',
  name: 'Private IP address',
  category: 'infrastructure',
  severity: 'medium',
  description: 'Private and link-local IPv4 and IPv6 addresses.',

  detect({ text }) {
    const findings: Finding[] = [];

    for (const match of text.matchAll(DOTTED_QUAD)) {
      const value = match[0];
      const start = match.index;
      if (value === undefined || start === undefined) continue;

      const octets = value.split('.').map(Number);
      // Rejects 999.1.1.1 and 010.0.0.1, which a regex alone would accept.
      if (octets.some((n) => n > 255) || /\b0\d/.test(value)) continue;

      const range = privateRange(octets);
      if (range === null) continue;

      findings.push({
        detectorId: 'private-ip',
        category: 'infrastructure',
        severity: 'medium',
        confidence: 0.85,
        span: { start, end: start + value.length },
        label: 'Private IP address',
        evidence: [`Falls inside ${range}`],
        redaction: { placeholder: 'IP' },
      });
    }

    for (const match of text.matchAll(PRIVATE_V6)) {
      const value = match[0];
      if (!isIpv6(value)) continue;

      findings.push({
        detectorId: 'private-ip',
        category: 'infrastructure',
        severity: 'medium',
        confidence: 0.85,
        span: { start: match.index, end: match.index + value.length },
        label: 'Private IP address',
        evidence: [
          /^fe/i.test(value) ? 'Falls inside fe80::/10 link-local' : 'Falls inside fc00::/7',
        ],
        redaction: { placeholder: 'IP' },
      });
    }

    return findings;
  },
};
