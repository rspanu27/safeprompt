import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { scanText } from './pipeline';
import { rehydrate } from './redaction/redact';

const LETTERS = [...'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz'];
const DIGITS = [...'23456789'];

const chars = (from: readonly string[], min: number, max: number): fc.Arbitrary<string> =>
  fc.array(fc.constantFrom(...from), { minLength: min, maxLength: max }).map((c) => c.join(''));

/** Mixed letters and digits, the way a generated password or key looks. */
const alphanumeric = fc
  .tuple(chars(LETTERS, 5, 14), chars(DIGITS, 3, 6), chars(LETTERS, 5, 14))
  .map((parts) => parts.join(''));

/** The same, with the punctuation a password manager adds inside it. */
const punctuated = (allowed: string): fc.Arbitrary<string> =>
  fc.tuple(alphanumeric, fc.constantFrom(...allowed), alphanumeric).map((parts) => parts.join(''));

/**
 * Every way a secret is written down that the scanner claims to handle.
 *
 * This is the promise behind "Paste redacted": whatever the value, none of it
 * is left in the text. Checking only that something was found would miss the
 * case where part of the secret is still there.
 */
const FORMS: readonly (readonly [string, fc.Arbitrary<string>, (secret: string) => string])[] = [
  ['env line', punctuated('!#$%&*+,-./:;=?@^_~|()[]{}<>'), (s) => `DB_PASSWORD=${s}`],
  ['quoted value', punctuated("!#$%&*+,-./:;=?@^_~|()[]{}<>'"), (s) => `password = "${s}"`],
  ['JSON', punctuated("!#$%&*+,-./:;=?@^_~|()[]{}<>'"), (s) => `{"client_secret": "${s}"}`],
  ['YAML', punctuated('!%&*+,-./:;=?@^_~|(){}'), (s) => `spec:\n  api_key: ${s}\n  port: 80`],
  [
    'escaped JSON',
    punctuated('!#$%&*+,-./:;=?@^_~|()[]{}'),
    (s) => `"{\\"password\\":\\"${s}\\"}"`,
  ],
  ['XML', punctuated("!#$%*+,-./:;=?@^_~|()[]{}'"), (s) => `<password>${s}</password>`],
  ['flag', punctuated('!#%*+,-./:=?@^_~'), (s) => `tool --password ${s} --quiet`],
  [
    'database URL',
    punctuated('!$%&*+,-./:;=?@^_~|()'),
    (s) => `postgres://svc:${s}@db.acme.io/orders`,
  ],
  [
    'database query',
    punctuated('!$%*+,-./:=?@^_~|()'),
    (s) => `postgres://db.acme.io/x?user=u&password=${s}`,
  ],
  [
    'web URL',
    punctuated('!$%&*+,-.:;=@^_~|()'),
    (s) => `clone https://deploy:${s}@git.acme.io/a.git`,
  ],
  ['query string', punctuated('!$%*+,-./:=?@^_~|()'), (s) => `URL=https://acme.io/v1?api_key=${s}`],
  ['bearer header', punctuated('._~+/-'), (s) => `Authorization: Bearer ${s}${s}`],
  ['prose', punctuated('!#$%&*+-/=@^_~'), (s) => `the password is ${s} until Friday`],
];

/** Text around the secret must not change whether it is found. */
const surroundings = fc.constantFrom<(text: string) => string>(
  (t) => t,
  (t) => `Why does this fail?\n\n${t}\n\nThanks`,
  (t) => `${t}\nNEXT=1`,
  (t) => `+${t}`,
);

describe('redacted text', () => {
  it.each(FORMS)('contains no part of a secret in: %s', (_, secrets, write) => {
    fc.assert(
      fc.property(secrets, surroundings, (secret, wrap) => {
        const text = wrap(write(secret));
        const result = scanText(text);

        // Six characters is enough to tell a leftover piece from a coincidence.
        for (let i = 0; i + 6 <= secret.length; i += 1) {
          expect(result.redacted, text).not.toContain(secret.slice(i, i + 6));
        }
        expect(rehydrate(result.redacted, result.placeholders)).toBe(text);
      }),
      { numRuns: 400 },
    );
  });

  it('contains no key material however a private key is cut off', () => {
    const line = chars([...LETTERS, ...DIGITS, '+', '/'], 64, 64);
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 6 }), fc.nat(), (lines, cut) => {
        const header = '-----BEGIN RSA PRIVATE KEY-----\n';
        const body = `${lines.join('\n')}\n-----END RSA PRIVATE KEY-----`;
        const { redacted } = scanText(header + body.slice(0, cut % (body.length + 1)));

        // A cut inside the END line leaves a piece of that line, which is no secret.
        const rest = redacted.replace('[PRIVATE_KEY_1]', '').trim();
        expect('-----END RSA PRIVATE KEY-----'.startsWith(rest), rest).toBe(true);
      }),
      { numRuns: 400 },
    );
  });
});

describe('scan time', () => {
  const n = 60_000;

  /**
   * Shaped to make each pattern start matching and then fail. The limit is
   * generous for a slow machine, and far below what quadratic time would take.
   */
  it.each([
    ['PEM headers', '-----BEGIN RSA PRIVATE KEY-----\n'.repeat(n / 32)],
    ['PEM footers', '-----END RSA PRIVATE KEY-----\n'.repeat(n / 30)],
    ['PEM body of plus signs', `-----BEGIN PRIVATE KEY-----\n${'+'.repeat(n)}`],
    ['PEM body of short lines', `-----BEGIN PRIVATE KEY-----\n${'ab \n'.repeat(n / 4)}`],
    ['base64 before a footer', `${'A'.repeat(n)}\n-----END PRIVATE KEY-----`],
    ['colons', ':'.repeat(n)],
    ['scheme separators', 'a://'.repeat(n / 4)],
    ['URL users', 'https://a:b'.repeat(n / 11)],
    ['open quotes', 'password="'.repeat(n / 10)],
    ['escaped quotes', 'password=\\"'.repeat(n / 11)],
    ['backslashes', `password=${'\\'.repeat(n)}`],
    ['open tags', '<password>'.repeat(n / 10)],
    ['tag with spaces', `<password ${' '.repeat(n)}`],
    ['open braces', 'password=${'.repeat(n / 11)],
    ['terraform variables', 'variable "db_password" { '.repeat(n / 25)],
    ['name entries', 'name: DB_PASSWORD\n'.repeat(n / 18)],
    ['mysql commands', 'mysql -u root '.repeat(n / 14)],
    ['curl commands', 'curl -s '.repeat(n / 8)],
    ['spaces after a name', `password${' '.repeat(n)}`],
    ['digits', '4'.repeat(n)],
    ['spaced digits', '4 '.repeat(n / 2)],
    ['plus digits', '+1 '.repeat(n / 3)],
    ['hex groups', 'fd00:'.repeat(n / 5)],
    ['phone labels', 'phone '.repeat(n / 6)],
    ['words with dashes', 'a-'.repeat(n / 2)],
    ['database schemes', 'postgres://a:'.repeat(n / 13)],
    ['one long database URL', `postgres://a:${'b@'.repeat(n / 2)}`],
    ['query parameters', `postgres://h/d?${'a=b&'.repeat(n / 4)}`],
    ['tokens', 'sk-'.repeat(n / 3)],
    ['env line', `API_KEY=${'a'.repeat(n)}`],
  ])('stays short for %s', (_, text) => {
    const start = Date.now();
    scanText(text);
    expect(Date.now() - start).toBeLessThan(1_500);
  });
});
