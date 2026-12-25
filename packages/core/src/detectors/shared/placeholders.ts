/**
 * Recognise dummy values.
 *
 * Documentation, READMEs and config templates contain a lot of values that look
 * like credentials, and they cause more false positives than anything else.
 * Detectors that match free-form values should check them here first.
 */

/** Values that are only ever a stand-in, whatever name they are assigned to. */
const EXACT = new Set([
  'changeme',
  'password123',
  'todo',
  'tbd',
  'none',
  'null',
  'nil',
  'undefined',
  'hidden',
  'sensitive',
  'required',
  'optional',
  'enabled',
  'disabled',
  'unknown',
  'missing',
  'invalid',
  'incorrect',
  'boolean',
  'integer',
  'notarealkey',
  // Values of the `credentials` option of fetch.
  'include',
  'omit',
  'same-origin',
]);

/** Words that mark the value they appear in as made up. */
const MARKERS = new Set([
  'your',
  'insert',
  'replace',
  'changeme',
  'example',
  'fake',
  'sample',
  'dummy',
  'placeholder',
  'redacted',
  'notarealkey',
]);

/** Words that describe a secret. A value made only of these names one, rather than being one. */
const GENERIC = new Set([
  'a',
  'api',
  'app',
  'db',
  'database',
  'foo',
  'bar',
  'here',
  'key',
  'my',
  'name',
  'pass',
  'passphrase',
  'passwd',
  'password',
  'secret',
  'some',
  'string',
  'test',
  'testing',
  'the',
  'token',
  'user',
  'username',
  'value',
]);

/** Well-known values published in vendor documentation. */
const KNOWN_DOC_VALUES = new Set([
  'AKIAIOSFODNN7EXAMPLE',
  'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
]);

/** `<token>`, `{{token}}`, `%TOKEN%`, `[token]`, `$TOKEN`, `$(command)`. */
const TEMPLATE = /^(?:<.*>|\{\{.*\}\}|%.*%|\[.*\]|\$[A-Z_][A-Z0-9_]*|\$[a-z_]+|\$\(.*\)?)$/;

/** `${TOKEN}`, or `${TOKEN:-default}`, whose default can be a real secret. */
const SHELL_VARIABLE = /^\$\{[^}:=-]{1,100}(?::?[-=]([^}]*))?\}$/;

/** `process.env.X`, `os.getenv("X")`, `ENV["X"]`: references to a secret, not the secret itself. */
const ENV_REFERENCE = /(?:process\s*\.\s*env|getenv|ENV\s*\[|Deno\s*\.\s*env)/i;

const SEQUENCES = [
  '01234567890123456789',
  'abcdefghijklmnopqrstuvwxyz',
  'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
];

/** Characters people hold down to fill a field. */
const FILLER_CHARACTERS = /[xXaA0*.#]/;

/** A run shorter than this turns up by chance. */
const MIN_RUN = 4;

/** `b` after `a`, `4` after `3`, and `0` after `9`. */
function follows(previous: string, char: string): boolean {
  if (previous === '9' && char === '0') return true;
  return char.charCodeAt(0) === previous.charCodeAt(0) + 1 && /[1-9b-zB-Z]/.test(char);
}

/**
 * How many characters belong to runs like `xxxxxxxx` or `12345678`.
 *
 * Case matters: `aBcDeF` is odd enough that it isn't assumed to be filler.
 */
function fillerLength(value: string): number {
  let total = 0;
  let repeat = 1;
  let sequence = 1;

  const close = (): void => {
    const run = Math.max(repeat, sequence);
    if (run >= MIN_RUN) total += run;
    repeat = 1;
    sequence = 1;
  };

  for (let i = 1; i < value.length; i += 1) {
    const char = value.charAt(i);
    const previous = value.charAt(i - 1);
    if (char === previous && sequence === 1 && FILLER_CHARACTERS.test(char)) repeat += 1;
    else if (repeat === 1 && follows(previous, char)) sequence += 1;
    else close();
  }

  close();
  return total;
}

/** `xxxx-xxxx`, `sk-1234567890abcdef`. Short mixtures like `abcd1234` are real, if weak. */
function isFiller(value: string): boolean {
  if (value.length < MIN_RUN) return false;
  if (new Set(value).size === 1) return true;

  const filler = fillerLength(value);
  return filler === value.length
    ? value.length >= 10 || SEQUENCES.some((s) => s.includes(value))
    : value.length >= 10 && filler >= value.length * 0.8;
}

/** Something a person would write as a word: letters, a short number, or filler. */
function isPlainWord(word: string): boolean {
  return /^[a-z]{1,20}$/.test(word) || /^\d{1,4}$/.test(word) || /^(.)\1+$/.test(word);
}

/** Letters and digits split into words. `YOUR_API_KEY` is your, api, key. */
const wordsOf = (value: string): string[] =>
  value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 0);

/**
 * A template, a reference, or a value that says it is made up.
 *
 * Judged on the whole value, not on whether a dummy-looking piece appears
 * somewhere in it. `Kx!12345678Rq` and `fake-Hq7Kd0Lm2` contain one, and
 * treating them as dummies would let real passwords through.
 */
export function isStandIn(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0) return true;

  if (KNOWN_DOC_VALUES.has(trimmed)) return true;

  const shell = SHELL_VARIABLE.exec(trimmed);
  if (shell !== null) return shell[1] === undefined || isPlaceholder(shell[1]);

  if (TEMPLATE.test(trimmed)) return true;
  if (ENV_REFERENCE.test(trimmed)) return true;

  // AWS ends its documentation keys this way.
  if (/EXAMPLE(?:KEY)?$/.test(trimmed)) return true;

  if (EXACT.has(trimmed.toLowerCase())) return true;
  if (isFiller(trimmed)) return true;

  const words = wordsOf(trimmed);
  return (
    words.length > 0 &&
    words.every(isPlainWord) &&
    words.some((w) => MARKERS.has(w) || w.startsWith('your'))
  );
}

/**
 * The same, for a value that should be a secret. `password` and `my-secret-key`
 * describe one; as a user or database name they would be perfectly real.
 */
export function isPlaceholder(value: string): boolean {
  if (isStandIn(value)) return true;
  const words = wordsOf(value);
  return words.length > 0 && words.every((w) => GENERIC.has(w));
}
