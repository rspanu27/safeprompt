import type { Detector, Finding } from '../types';

/** `+31 6 12345678`. */
const INTERNATIONAL = /(?<![\w+.])\+[1-9]\d{0,2}(?:[ .-]?\(\d{1,4}\))?(?:[ .-]?\d){6,14}(?![\w+])/g;

/** `(415) 867-5309` and `415-867-5309`. */
const NORTH_AMERICAN = /(?<![\w+.(-])(?:\([2-9]\d{2}\) ?|[2-9]\d{2}-)[2-9]\d{2}-\d{4}(?![\w-])/g;

/** A number in any other format, when the text says what it is. */
const LABELLED =
  /\b(?:tele)?(?:phone|mobile|tel|cell|whatsapp|gsm)(?:[ _-]?(?:number|no|nr))?["']?[ \t]*[.:=]?[ \t]*["']?(\(?0\d{0,4}\)?(?:[ ./-]?\d){6,12})(?![\w-])/gi;

const digitsOf = (value: string): string => value.replace(/\D/g, '');

/** 555-0100 to 555-0199 are set aside for fiction, and a repeated digit is filler. */
function isMadeUp(digits: string): boolean {
  return /55501\d\d$/.test(digits) || /(\d)\1{6}/.test(digits);
}

export const phoneDetector: Detector = {
  id: 'phone',
  name: 'Phone number',
  category: 'pii',
  severity: 'low',
  description: 'Phone numbers in international or labelled form.',

  detect({ text }) {
    const findings: Finding[] = [];

    const push = (value: string, start: number, evidence: string): void => {
      const digits = digitsOf(value);
      if (digits.length < 8 || digits.length > 15 || isMadeUp(digits)) return;

      findings.push({
        detectorId: 'phone',
        category: 'pii',
        severity: 'low',
        confidence: 0.8,
        span: { start, end: start + value.length },
        label: 'Phone number',
        evidence: [evidence],
        redaction: { placeholder: 'PHONE' },
      });
    };

    for (const match of text.matchAll(INTERNATIONAL)) {
      // An added line in a diff starts with a plus as well.
      const atLineStart = match.index === 0 || text[match.index - 1] === '\n';
      if (atLineStart && !/[ ().-]/.test(match[0])) continue;
      push(match[0], match.index, 'Written with a country code');
    }

    for (const match of text.matchAll(NORTH_AMERICAN)) {
      push(match[0], match.index, 'Written like a North American phone number');
    }

    for (const match of text.matchAll(LABELLED)) {
      const value = match[1] ?? '';
      push(value, match.index + match[0].length - value.length, 'Labelled as a phone number');
    }

    return findings;
  },
};
