import type { Finding } from '@safeprompt/core';
import { describe, expect, it } from 'vitest';
import { findLeaks } from './leaks';

const scanCovering =
  (...spans: [number, number][]) =>
  () => ({
    findings: spans.map(([start, end]): Finding => ({
      detectorId: 'd',
      category: 'secret',
      severity: 'high',
      confidence: 1,
      span: { start, end },
      label: 'd',
      evidence: [],
      redaction: { placeholder: 'X' },
    })),
  });

const corpus = [{ id: 's', text: 'key SECRET', expected: [{ detectorId: 'd', value: 'SECRET' }] }];

describe('findLeaks', () => {
  it('is empty when the whole value is covered', () => {
    expect(findLeaks(corpus, scanCovering([4, 10]))).toEqual([]);
  });

  it('reports a value that is only partly covered', () => {
    expect(findLeaks(corpus, scanCovering([4, 8]))).toEqual([{ sampleId: 's', value: 'SECRET' }]);
  });

  it('reports a value that nothing found', () => {
    expect(findLeaks(corpus, scanCovering())).toHaveLength(1);
  });

  it('allows the same word to appear elsewhere in the text', () => {
    const sample = { id: 's', text: 'SECRET SECRET', expected: corpus[0]?.expected ?? [] };
    expect(findLeaks([sample], scanCovering([7, 13]))).toEqual([]);
  });
});
