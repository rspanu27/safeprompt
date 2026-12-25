import { describe, expect, it } from 'vitest';
import { privateKeyDetector } from './private-key';
import { resolveOverlaps } from '../resolve/overlaps';

const detect = (text: string) => privateKeyDetector.detect({ text, context: 'plain-text' });

const RSA_BLOCK = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'MIIEowIBAAKCAQEAx4fmHy6Yw1kQ0nFvKPRlpVvFQ2mZ8kXqL3nT7bJcYdWwGpAs',
  'RtZvNhKuEiMoPqLsXyBcDfGhJkLmNpQrStUvWxYzAbCdEfGhIjKlMnOpQrStUvWx',
  '-----END RSA PRIVATE KEY-----',
].join('\n');

describe('privateKeyDetector', () => {
  it('spans a complete PEM block', () => {
    const text = `key = """\n${RSA_BLOCK}\n"""`;
    const resolved = resolveOverlaps(detect(text));
    const [finding] = resolved;

    expect(resolved).toHaveLength(1);
    expect(text.slice(finding?.span.start ?? 0, finding?.span.end ?? 0)).toBe(RSA_BLOCK);
    expect(finding?.severity).toBe('critical');
  });

  it('recognises OpenSSH and EC blocks', () => {
    const openssh = '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----';
    const ec = '-----BEGIN EC PRIVATE KEY-----\nabc\n-----END EC PRIVATE KEY-----';

    expect(resolveOverlaps(detect(openssh))).toHaveLength(1);
    expect(resolveOverlaps(detect(ec))).toHaveLength(1);
  });

  it('flags a truncated block with lower confidence', () => {
    const [finding] = detect('-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA');

    expect(finding?.confidence).toBeLessThan(1);
    expect(finding?.evidence).toContain('PEM header with no matching END marker');
  });

  it('covers the body of a key cut off before its END line', () => {
    const key = '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEAx4fmHy6Yw1kQ\nRtZvNhKuEi';
    const text = `${key}\n\nthat is the key I use`;
    const [finding] = detect(text);

    expect(text.slice(finding?.span.start, finding?.span.end)).toBe(key);
  });

  it('covers a cut-off key written as one line with escaped line breaks', () => {
    const text = String.raw`key: "-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBgkqhkiG9w0B\nAQEFAASCBKcw"`;
    const [finding] = detect(text);

    expect(text.slice(finding?.span.start, finding?.span.end)).toContain('AQEFAASCBKcw');
  });

  it('covers an indented key and one with encryption headers', () => {
    const indented =
      '  -----BEGIN RSA PRIVATE KEY-----\n    MIIEowIBAAKCAQEAx4fmHy6Yw1kQ\n    RtZvNhKu';
    const encrypted = [
      '-----BEGIN RSA PRIVATE KEY-----',
      'Proc-Type: 4,ENCRYPTED',
      'DEK-Info: AES-128-CBC,7B2C41D0E5',
      '',
      'MIIEowIBAAKCAQEAx4fmHy6Yw1kQ',
    ].join('\n');

    for (const text of [indented, encrypted]) {
      const [finding] = detect(text);
      expect(finding?.span.end).toBe(text.length);
    }
  });

  it('covers a key whose first lines were cut off', () => {
    const body = 'RtZvNhKuEiMoPqLsXyBcDfGhJkLm\nQ0nFvKPRlpVvFQ2m==\n-----END RSA PRIVATE KEY-----';
    const text = `here is the rest of it:\n${body}\nthanks`;
    const [finding] = detect(text);

    expect(text.slice(finding?.span.start, finding?.span.end)).toBe(body);
  });

  it('does not join a cut-off key to a later complete one', () => {
    const text = `-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n\nand the new one:\n${RSA_BLOCK}`;
    const spans = detect(text).map((f) => text.slice(f.span.start, f.span.end));

    expect(spans).toEqual(['-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA', RSA_BLOCK]);
  });

  it('does not match a public key block', () => {
    expect(detect('-----BEGIN PUBLIC KEY-----\nabc\n-----END PUBLIC KEY-----')).toHaveLength(0);
  });

  it('does not match a certificate', () => {
    expect(detect('-----BEGIN CERTIFICATE-----\nabc\n-----END CERTIFICATE-----')).toHaveLength(0);
  });

  it('does not match prose about private keys', () => {
    expect(detect('Never paste your private key into a chat window.')).toHaveLength(0);
  });
});
