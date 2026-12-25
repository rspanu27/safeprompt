import { describe, expect, it } from 'vitest';
import type { Detector } from '../types';
import { creditCardDetector } from './credit-card';
import { ibanDetector } from './iban';
import { phoneDetector } from './phone';

const values = (detector: Detector) => (text: string) =>
  detector.detect({ text, context: 'plain-text' }).map((f) => text.slice(f.span.start, f.span.end));

describe('creditCardDetector', () => {
  const cards = values(creditCardDetector);

  it('finds valid numbers, solid or grouped', () => {
    expect(cards('card 4539 1488 0343 6467, exp 04/29')).toEqual(['4539 1488 0343 6467']);
    expect(cards('5425233430109903')).toEqual(['5425233430109903']);
    expect(cards('4539-1488-0343-6467')).toEqual(['4539-1488-0343-6467']);
    expect(cards('3742 454554 00126')).toEqual(['3742 454554 00126']);
  });

  it('ignores a number with a wrong check digit or an unknown issuer', () => {
    expect(cards('4539 1488 0343 6468')).toEqual([]);
    expect(cards('9999 9999 9999 9995')).toEqual([]);
  });

  it('ignores the numbers payment providers publish for testing', () => {
    expect(cards('4242 4242 4242 4242 and 4111111111111111')).toEqual([]);
  });

  it('ignores ids, timestamps and lists that happen to be long', () => {
    expect(cards('1767225600000 17672256000001234 id-4539148803436467')).toEqual([]);
    expect(cards('45 39 14 88 03 43 64 67')).toEqual([]);
    expect(cards('0.4539148803436467')).toEqual([]);
  });
});

describe('ibanDetector', () => {
  const ibans = values(ibanDetector);

  it('finds valid numbers, solid or grouped, and stops at the end of them', () => {
    expect(ibans('to NL91 ABNA 0417 1643 00 before Friday')).toEqual(['NL91 ABNA 0417 1643 00']);
    expect(ibans('DE89370400440532013000')).toEqual(['DE89370400440532013000']);
    expect(ibans('GB82 WEST 1234 5698 7654 32 EUR')).toEqual(['GB82 WEST 1234 5698 7654 32']);
  });

  it('ignores wrong check digits, unknown countries and longer strings', () => {
    expect(ibans('NL92 ABNA 0417 1643 00')).toEqual([]);
    expect(ibans('XX91 ABNA 0417 1643 00')).toEqual([]);
    expect(ibans('NL91ABNA0417164300AB')).toEqual([]);
    expect(ibans('AL12 is a road')).toEqual([]);
  });
});

describe('phoneDetector', () => {
  const phones = values(phoneDetector);

  it('finds international, North American and labelled numbers', () => {
    expect(phones('call +31 6 18472953 today')).toEqual(['+31 6 18472953']);
    expect(phones('+44 (0)20 7946 1834')).toEqual(['+44 (0)20 7946 1834']);
    expect(phones('reach me on (415) 867-5309 or 212-664-7665')).toEqual([
      '(415) 867-5309',
      '212-664-7665',
    ]);
    expect(phones('phone: 06-18472953')).toEqual(['06-18472953']);
    expect(phones('{"phoneNumber": "0201847295"}')).toEqual(['0201847295']);
  });

  it('ignores numbers that are something else', () => {
    for (const text of [
      '+20260302110419 added line',
      '+    const x = 1234567890;',
      'call 555-0142 or +1 415 555 0142',
      'order 0618472953 shipped',
      '2026-03-02 11:04:19.123',
      'offset +0200 and 1+1234567890',
      'phone: 0000000000',
      '192.168.100.200',
    ]) {
      expect(phones(text), text).toEqual([]);
    }
  });
});
