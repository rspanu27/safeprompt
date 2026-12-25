import type { Detector, Finding } from '../types';

/** Digits with at most one space or dash between them, not part of a longer number or word. */
const CANDIDATE = /(?<![\w.+-])\d(?:[ -]?\d){13,18}(?![\w-])/g;

/** Starting digits and lengths of the networks that issue cards. */
const NETWORKS: readonly (readonly [name: string, pattern: RegExp])[] = [
  ['Visa', /^4(?:\d{15}|\d{18})$/],
  ['Mastercard', /^(?:5[1-5]\d{14}|2(?:22[1-9]|2[3-9]\d|[3-6]\d\d|7[01]\d|720)\d{12})$/],
  ['American Express', /^3[47]\d{13}$/],
  ['Discover', /^6(?:011|4[4-9]\d|5\d\d)\d{12}$/],
  ['Diners Club', /^3(?:0[0-5]|[68]\d)\d{11}$/],
  ['JCB', /^35(?:2[89]|[3-8]\d)\d{12}$/],
];

/** Published by payment providers for testing, so they turn up in code all the time. */
const TEST_NUMBERS = new Set([
  '4242424242424242',
  '4111111111111111',
  '4012888888881881',
  '4000056655665556',
  '4000000000000002',
  '4000000000009995',
  '4000002500003155',
  '5555555555554444',
  '5105105105105100',
  '5200828282828210',
  '2223003122003222',
  '378282246310005',
  '371449635398431',
  '6011111111111117',
  '6011000990139424',
  '3056930009020004',
  '30569309025904',
  '38520000023237',
  '3566002020360505',
  '3530111333300000',
]);

/** The check digit every card number carries. One random number in ten passes. */
function passesLuhn(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** Cards are written solid, in fours, or as 4-6-5 and 4-6-4. Anything else is a list of numbers. */
function isGroupedLikeACard(value: string): boolean {
  const groups = value.split(/[ -]/).map((g) => g.length);
  if (groups.length === 1) return true;
  if (value.includes(' ') && value.includes('-')) return false;
  return groups.slice(0, -1).every((g) => g === 4) || /^4,6,[45]$/.test(groups.join(','));
}

export const creditCardDetector: Detector = {
  id: 'credit-card',
  name: 'Payment card number',
  category: 'pii',
  severity: 'high',
  description: 'Payment card numbers, checked by issuer and check digit.',

  detect({ text }) {
    const findings: Finding[] = [];

    for (const match of text.matchAll(CANDIDATE)) {
      const value = match[0];
      const digits = value.replace(/[ -]/g, '');
      if (TEST_NUMBERS.has(digits) || /(\d)\1{6}/.test(digits)) continue;

      const network = NETWORKS.find(([, pattern]) => pattern.test(digits))?.[0];
      if (network === undefined || !isGroupedLikeACard(value) || !passesLuhn(digits)) continue;

      findings.push({
        detectorId: 'credit-card',
        category: 'pii',
        severity: 'high',
        confidence: 0.9,
        span: { start: match.index, end: match.index + value.length },
        label: 'Payment card number',
        evidence: [`${network} number with a valid check digit`],
        redaction: { placeholder: 'CARD' },
      });
    }

    return findings;
  },
};
