import { scanText, type ScanResult } from '@safeprompt/core';
import type { Sample } from './corpus';

export interface Leak {
  readonly sampleId: string;
  readonly value: string;
}

/**
 * Expected values that are still readable in the redacted text.
 *
 * The detector scores count a finding as correct if it overlaps the value, so
 * one that covers half a password still scores full marks. This runs the whole
 * scanner and asks what the user cares about: is any of it left?
 */
export function findLeaks(
  corpus: readonly Sample[],
  scan: (text: string) => Pick<ScanResult, 'findings'> = scanText,
): Leak[] {
  const leaks: Leak[] = [];

  for (const sample of corpus) {
    const { findings } = scan(sample.text);
    const values = new Set(sample.expected.map((e) => e.value));

    for (const value of values) {
      // The same word can appear in the text around it, as "staging" does in
      // "fails in staging: postgres://…/staging", so one covered copy is enough.
      let covered = false;
      for (
        let at = sample.text.indexOf(value);
        at !== -1;
        at = sample.text.indexOf(value, at + 1)
      ) {
        const end = at + value.length;
        covered ||= findings.some((f) => f.span.start <= at && end <= f.span.end);
      }
      if (!covered) leaks.push({ sampleId: sample.id, value });
    }
  }

  return leaks;
}
