import { describe, expect, it } from 'vitest';
import { maskValue } from './mask';

describe('maskValue', () => {
  it('shows only the ends, and less of a short value', () => {
    expect(maskValue('sk_live_51H8xQ2KdLmNpQrStUvWx')).toBe('sk_l••••••UvWx');
    expect(maskValue('10.0.4.17')).toBe('10••••••17');
    expect(maskValue('hunter2')).toBe('•••••••');
  });

  it('puts a value with line breaks on one line', () => {
    expect(maskValue('-----BEGIN KEY-----\nMIIE\nabcd')).toBe('----••••••abcd');
  });
});
