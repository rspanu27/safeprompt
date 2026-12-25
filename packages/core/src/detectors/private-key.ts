import type { Detector, Finding } from '../types';

const BEGIN_MARKER = /-----BEGIN ((?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?)-----/g;
const END_MARKER = /-----END (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----/g;

/**
 * Between lines: real whitespace, `\n` written out in a string, or a quote or
 * diff marker. Bounded, because `+` is also a base64 character and an open
 * ended run of them could be split in quadratically many ways.
 */
const GAP = String.raw`(?:\s|\\r|\\n|["'+>|]){1,40}`;

/** Headers an encrypted or PGP key carries above its base64. */
const HEADER = String.raw`(?:Proc-Type|DEK-Info|Version|Comment|Hash|Charset):[^\n\\]*`;

/**
 * The part of a cut-off key that did make it into the paste: headers and
 * base64 lines, then one last line of any length, since that is where the cut
 * usually falls.
 */
const BODY = new RegExp(
  `(?:${GAP}(?:${HEADER}|=?[A-Za-z0-9+/]{16,}={0,2}))*(?:${GAP}=?[A-Za-z0-9+/]+={0,2}(?=["']?[ \\t]*(?:\\n|\\\\n|$)))?`,
  'y',
);

/** A line of a key read backwards from an END marker whose BEGIN was cut off. */
const TAIL_LINE = /^\s*[>|+-]?\s*["']?=?[A-Za-z0-9+/]+={0,2}["']?\s*$/;

/** How far back to look for lines belonging to a key with no BEGIN marker. */
const TAIL_LOOKBACK = 8_192;

function bodyEnd(text: string, from: number): number {
  BODY.lastIndex = from;
  const match = BODY.exec(text);
  return match === null ? from : from + match[0].trimEnd().length;
}

function tailStart(text: string, end: number): number {
  const windowStart = Math.max(0, end - TAIL_LOOKBACK);
  // Same length, so positions still line up with the original.
  const lines = text.slice(windowStart, end).replaceAll('\\n', ' \n').split('\n');

  let start = end;
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i] ?? '';
    const isLast = i === lines.length - 1;
    if (!(isLast && line.trim() === '') && !TAIL_LINE.test(line)) break;
    start -= line.length + (isLast ? 0 : 1);
  }

  // Don't swallow the blank space in front of the first key line.
  const tail = text.slice(start, end);
  return start + tail.length - tail.trimStart().length;
}

export const privateKeyDetector: Detector = {
  id: 'private-key',
  name: 'Private key',
  category: 'secret',
  severity: 'critical',
  description: 'PEM-encoded private keys, including RSA, EC, OpenSSH and PGP.',

  detect({ text }) {
    const findings: Finding[] = [];

    const push = (start: number, end: number, confidence: number, evidence: string): void => {
      findings.push({
        detectorId: 'private-key',
        category: 'secret',
        severity: 'critical',
        confidence,
        span: { start, end },
        label: 'Private key',
        evidence: [evidence],
        redaction: { placeholder: 'PRIVATE_KEY' },
      });
    };

    const begins = [...text.matchAll(BEGIN_MARKER)];
    // Kinds with no END marker left in the text, so it isn't searched again for
    // every BEGIN: a long run of BEGIN lines would make that quadratic.
    const unclosed = new Set<string>();

    for (const [i, match] of begins.entries()) {
      const start = match.index;
      const kind = match[1] ?? 'PRIVATE KEY';
      const headerEnd = start + match[0].length;
      const next = begins[i + 1]?.index ?? text.length;

      const closing = `-----END ${kind}-----`;
      const close = unclosed.has(kind) ? -1 : text.indexOf(closing, headerEnd);
      if (close === -1) unclosed.add(kind);

      if (close !== -1 && close < next) {
        push(start, close + closing.length, 1, `Complete PEM block: ${kind}`);
      } else {
        push(start, bodyEnd(text, headerEnd), 0.85, 'PEM header with no matching END marker');
      }
    }

    for (const match of text.matchAll(END_MARKER)) {
      const start = match.index;
      const end = start + match[0].length;
      if (findings.some((f) => f.span.start < end && start < f.span.end)) continue;

      push(tailStart(text, start), end, 0.85, 'PEM footer with no matching BEGIN marker');
    }

    return findings;
  },
};
