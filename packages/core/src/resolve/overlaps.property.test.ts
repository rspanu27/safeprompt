import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveOverlaps } from './overlaps';
import { SEVERITY_RANK } from '../severity';
import { textWithFindingsArb } from '../testing/arbitraries';
import type { Finding } from '../types';

const key = (f: Finding): string => `${f.detectorId}:${f.span.start}-${f.span.end}`;

/** Which characters are inside any of the spans. Too simple to get wrong. */
function covered(length: number, findings: readonly Finding[]): boolean[] {
  return Array.from({ length }, (_, i) =>
    findings.some((f) => f.span.start <= i && i < f.span.end),
  );
}

describe('resolveOverlaps (properties)', () => {
  it('covers exactly the characters the findings covered', () => {
    fc.assert(
      fc.property(textWithFindingsArb, ([text, raw]) => {
        expect(covered(text.length, resolveOverlaps(raw))).toEqual(covered(text.length, raw));
      }),
      { numRuns: 1000 },
    );
  });

  it('never returns two spans that overlap', () => {
    fc.assert(
      fc.property(textWithFindingsArb, ([, raw]) => {
        const resolved = resolveOverlaps(raw);
        for (let i = 1; i < resolved.length; i += 1) {
          expect(resolved[i]?.span.start).toBeGreaterThanOrEqual(resolved[i - 1]?.span.end ?? 0);
        }
      }),
    );
  });

  it('returns survivors ordered by position', () => {
    fc.assert(
      fc.property(textWithFindingsArb, ([, raw]) => {
        const starts = resolveOverlaps(raw).map((f) => f.span.start);
        expect(starts).toEqual([...starts].sort((a, b) => a - b));
      }),
    );
  });

  it('names each result after the most serious finding inside it', () => {
    fc.assert(
      fc.property(textWithFindingsArb, ([, raw]) => {
        for (const survivor of resolveOverlaps(raw)) {
          const inside = raw.filter(
            (f) => f.span.start < survivor.span.end && survivor.span.start < f.span.end,
          );
          const worst = Math.max(...inside.map((f) => SEVERITY_RANK[f.severity]));

          expect(SEVERITY_RANK[survivor.severity]).toBe(worst);
          expect(inside.map((f) => f.detectorId)).toContain(survivor.detectorId);
        }
      }),
    );
  });

  it('always keeps a finding of the highest severity present', () => {
    fc.assert(
      fc.property(textWithFindingsArb, ([, raw]) => {
        if (raw.length === 0) return;

        const worst = Math.max(...raw.map((f) => SEVERITY_RANK[f.severity]));
        const kept = resolveOverlaps(raw).some((f) => SEVERITY_RANK[f.severity] === worst);

        expect(kept).toBe(true);
      }),
    );
  });

  it('does not depend on input order', () => {
    fc.assert(
      fc.property(textWithFindingsArb, ([, raw]) => {
        const forwards = resolveOverlaps(raw).map(key);
        const backwards = resolveOverlaps([...raw].reverse()).map(key);
        expect(backwards).toEqual(forwards);
      }),
    );
  });
});
