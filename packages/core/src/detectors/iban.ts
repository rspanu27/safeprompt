import type { Detector, Finding } from '../types';

/** Length of an IBAN by country, from the SWIFT registry. */
// prettier-ignore
const LENGTHS: Readonly<Record<string, number>> = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BR: 29, BY: 28,
  CH: 21, CR: 22, CY: 28, CZ: 24, DE: 22, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18,
  FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18, GR: 27, GT: 28, HR: 21, HU: 28, IE: 22,
  IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32, LI: 21, LT: 20,
  LU: 20, LV: 21, LY: 25, MC: 27, MD: 24, ME: 22, MK: 19, MR: 27, MT: 31, MU: 30, NL: 18,
  NO: 15, PK: 24, PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22, SA: 24, SC: 31, SD: 18,
  SE: 24, SI: 19, SK: 24, SM: 27, ST: 25, SV: 28, TL: 23, TN: 24, TR: 26, UA: 29, VA: 22,
  VG: 24, XK: 20,
};

/** Country, check digits and the start of the account. The rest is read by length. */
const START = /(?<![A-Za-z0-9])([A-Za-z]{2})\d{2}(?= ?[A-Za-z0-9])/g;

/** The number formed by moving the first four characters to the end leaves 1 modulo 97. */
function passesMod97(iban: string): boolean {
  let remainder = 0;
  for (const char of iban.slice(4) + iban.slice(0, 4)) {
    // A is 10 and Z is 35, which is also what base 36 makes of them.
    for (const digit of String(parseInt(char, 36))) {
      remainder = (remainder * 10 + Number(digit)) % 97;
    }
  }
  return remainder === 1;
}

/** Read `length` characters, allowing one space between groups. Null if the text runs out. */
function read(text: string, start: number, length: number): { iban: string; end: number } | null {
  let iban = '';
  let i = start;
  while (iban.length < length) {
    const char = text[i] ?? '';
    if (/[A-Za-z0-9]/.test(char)) iban += char;
    else if (char !== ' ' || text[i - 1] === ' ') return null;
    i += 1;
  }
  return /[A-Za-z0-9]/.test(text[i] ?? '') ? null : { iban: iban.toUpperCase(), end: i };
}

export const ibanDetector: Detector = {
  id: 'iban',
  name: 'Bank account number',
  category: 'pii',
  severity: 'medium',
  description: 'International bank account numbers, checked by length and check digits.',

  detect({ text }) {
    const findings: Finding[] = [];

    for (const match of text.matchAll(START)) {
      const country = (match[1] ?? '').toUpperCase();
      const length = LENGTHS[country];
      if (length === undefined) continue;

      const found = read(text, match.index, length);
      if (found === null || !passesMod97(found.iban)) continue;

      findings.push({
        detectorId: 'iban',
        category: 'pii',
        severity: 'medium',
        confidence: 0.98,
        span: { start: match.index, end: found.end },
        label: 'Bank account number',
        evidence: [`IBAN for country ${country} with valid check digits`],
        redaction: { placeholder: 'IBAN' },
      });
    }

    return findings;
  },
};
