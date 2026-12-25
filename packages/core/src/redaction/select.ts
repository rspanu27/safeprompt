import { SEVERITY_RANK } from '../severity';
import type { Finding, ScanResult } from '../types';
import { redact } from './redact';

type Scanned = Pick<ScanResult, 'findings' | 'placeholders'>;

/** One distinct value in a scan, however many times it appears. */
export interface RedactedValue {
  readonly token: string;
  readonly value: string;
  /** The most serious finding for this value. */
  readonly finding: Finding;
  readonly count: number;
}

/** What each token in the redacted text stands for, in order of first appearance. */
export function redactedValues(
  input: string,
  { findings, placeholders }: Scanned,
): RedactedValue[] {
  const tokens = new Map<string, string>();
  for (const [token, value] of placeholders) {
    tokens.set(`${token.slice(1, token.lastIndexOf('_'))} ${value}`, token);
  }

  const values = new Map<string, RedactedValue>();
  for (const finding of findings) {
    const value = input.slice(finding.span.start, finding.span.end);
    const token = tokens.get(`${finding.redaction.placeholder} ${value}`);
    if (token === undefined) continue;

    const seen = values.get(token);
    const worse =
      seen === undefined || SEVERITY_RANK[finding.severity] > SEVERITY_RANK[seen.finding.severity];
    values.set(token, {
      token,
      value,
      finding: worse ? finding : seen.finding,
      count: (seen?.count ?? 0) + 1,
    });
  }

  return [...values.values()];
}

/** The redacted text with some values left as they are. The other tokens don't change. */
export function redactExcept(input: string, scanned: Scanned, kept: ReadonlySet<string>): string {
  const keptValues = redactedValues(input, scanned).filter((v) => kept.has(v.token));
  const isKept = (finding: Finding): boolean => {
    const value = input.slice(finding.span.start, finding.span.end);
    return keptValues.some(
      (k) => k.value === value && k.finding.redaction.placeholder === finding.redaction.placeholder,
    );
  };

  return redact(
    input,
    scanned.findings.filter((f) => !isKept(f)),
    { known: scanned.placeholders },
  ).text;
}
