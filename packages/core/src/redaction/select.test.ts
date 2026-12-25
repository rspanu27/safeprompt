import { describe, expect, it } from 'vitest';
import { scanText } from '../pipeline';
import { redactExcept, redactedValues } from './select';

const TEXT = 'ask dana@acme.io or lee@acme.io about 10.0.4.17, then dana@acme.io again';

describe('redactedValues', () => {
  it('lists each distinct value once, with its token and count', () => {
    const values = redactedValues(TEXT, scanText(TEXT));

    expect(values.map((v) => [v.token, v.value, v.count])).toEqual([
      ['[EMAIL_1]', 'dana@acme.io', 2],
      ['[EMAIL_2]', 'lee@acme.io', 1],
      ['[IP_1]', '10.0.4.17', 1],
    ]);
  });
});

describe('redactExcept', () => {
  it('leaves the kept values and does not renumber the others', () => {
    const result = scanText(TEXT);

    expect(redactExcept(TEXT, result, new Set(['[EMAIL_1]']))).toBe(
      'ask dana@acme.io or [EMAIL_2] about [IP_1], then dana@acme.io again',
    );
  });

  it('matches the normal redaction when nothing is kept, and the input when everything is', () => {
    const result = scanText(TEXT);

    expect(redactExcept(TEXT, result, new Set())).toBe(result.redacted);
    expect(redactExcept(TEXT, result, new Set(result.placeholders.keys()))).toBe(TEXT);
  });
});

describe('scanning twice in one conversation', () => {
  it('gives a value the same token both times and a new value a new one', () => {
    const first = scanText('mail dana@acme.io');
    const second = scanText('mail lee@acme.io and dana@acme.io', { known: first.placeholders });

    expect(second.redacted).toBe('mail [EMAIL_2] and [EMAIL_1]');
  });
});
