import type { Detector, Finding } from '../types';
import { DATABASE_SCHEME } from './database-url';
import { isPlaceholder } from './shared/placeholders';
import { hasLettersAndDigits, isCodeReference, looksGenerated } from './shared/values';

/**
 * A name and the separator after it. Names may be quoted, as they are in JSON
 * and Python dicts, and the quotes escaped, as they are in JSON inside a string.
 *
 * The separator may not cross a newline. With `\s*` a harmless name on one line
 * swallows the assignment on the next, and the secret below it is never seen.
 */
const ASSIGNMENT =
  /(?<![A-Za-z0-9_])([A-Za-z_][A-Za-z0-9_.-]{0,60})\\*["'`]?[ \t]*(?:=>|:=|:|={1,3})[ \t]*/g;

/**
 * Read from the position after the separator. In order: a string inside a
 * string, a quoted string, and a bare value.
 *
 * A quoted value runs to its closing quote, or to the end of the line if the
 * paste was cut off before it.
 */
const ESCAPED_QUOTED = /\\+(["'])([^"'\n]{4,}?)(?=\\+\1)/y;
const QUOTED = /(["'`])((?:(?!\1)[^\\\n]|\\.){4,})/y;
const BARE = /(?:\$\{[^}\n]{0,200}\}|[^\s"'`,;{}()])+/y;
/** In `NAME=value` at the start of a line, everything up to the space is the value. */
const ENV_LINE = /\S+/y;
/** In `name: value`, the same as long as nothing else follows on the line. */
const YAML_LINE = /\S+(?=[ \t]*(?:[ \t]#[^\n]*)?\r?(?:\n|$))/y;
/** In a query string the value ends at the next parameter, or where a Markdown link does. */
const QUERY = /(?:(?!\)\])[^\s&#"'`<>])+/y;

type Style = 'env' | 'yaml' | 'query' | 'code';

/**
 * Matched anywhere inside the name rather than against the whole of it, so
 * `DB_PASSWORD` and `stripe.apiKey` are caught alongside a bare `password`.
 */
const SECRET_NAME =
  /passwd|password|passphrase|pwd|secret|api[_.-]?key|(?:access|account|encryption|signing|master)[_.-]?key|(?:access|auth)[_.-]?token|private[_.-]?key|credential|(?:^|[_.-])pass$/i;

/** Names that hold secrets often enough to look, but only when the value looks like one. */
const TOKEN_NAME =
  /token$|(?:^|[_.-])(?:session(?:[_.-]?id)?|sid|jsessionid|phpsessid|jwt|bearer)$/i;

/** `password_file`, `secretName`, `api_key_url`: about a secret, not the secret. */
const DESCRIBING_WORDS =
  'file|path|dir|url|uri|name|ref|arn|type|field|label|length|policy|hint|version|expiry|expires|ttl|enabled|required';
const DESCRIBES_A_SECRET = new RegExp(
  `[_.-](?:${DESCRIBING_WORDS}|${DESCRIBING_WORDS.toUpperCase()})$|[a-z](?:${DESCRIBING_WORDS.replace(/\b[a-z]/g, (c) => c.toUpperCase())})$`,
);

/** `variable "db_password" { default = "…" }` */
const TERRAFORM_DEFAULT =
  /\bvariable[ \t]+"([^"\n]{1,60})"[ \t]*\{[^}]{0,400}?\bdefault[ \t]*=[ \t]*"([^"\n]{4,})"/g;

/** `- name: DB_PASSWORD` and `value: …` on the next line, or the same pair in JSON. */
const NAME_VALUE =
  /["']?\b(?:name|key)["']?[ \t]*[:=][ \t]*["']?([A-Za-z_][\w.-]{0,60})["']?[ \t]*,?\s{0,60}["']?value["']?[ \t]*[:=][ \t]*(?:"([^"\n]{4,})"|'([^'\n]{4,})'|([^\s"',;{}]{6,}))/gi;

/** `<password>…</password>` */
const XML_ELEMENT = /<([A-Za-z][\w:.-]{0,60})(?:[ \t][^<>\n]{0,200})?>([^<>\n]{4,300})<\/\1>/g;

/** `--password hunter2`. The `--password=hunter2` form is an ordinary assignment. */
const CLI_FLAG =
  /(?<![\w-])--?(password|passwd|pass|pwd|token|secret|api-?key|access-?key|access-?token|auth-?token|client-?secret|secret-?key)[ \t]+(?:"([^"\n]{4,})"|'([^'\n]{4,})'|([^\s"'<>$-][^\s"'<>]{3,}))/gi;

/** `mysql -u root -phunter2`: MySQL's short flag takes the password with no space. */
const MYSQL_FLAG =
  /\b(?:mysql|mysqldump|mysqladmin|mariadb)\b[^\n|;]{0,200}?\s-p(?:"([^"\n]{4,})"|'([^'\n]{4,})'|([^\s"']{4,}))/g;

/** `sshpass -p hunter2` */
const SSHPASS_FLAG = /\bsshpass[ \t]+-p[ \t]*(?:"([^"\n]{4,})"|'([^'\n]{4,})'|([^\s"']{4,}))/g;

/** `define('DB_PASSWORD', '…')`, `setenv("API_KEY", "…")` */
const NAME_ARGUMENT =
  /(["'])([A-Za-z_][\w.-]{0,60})\1[ \t]*,[ \t]*(?:"([^"\n]{4,})"|'([^'\n]{4,})')/g;

/** `WITH PASSWORD '…'`, `IDENTIFIED BY '…'`, `ConvertTo-SecureString "…"` */
const KEYWORD_VALUE =
  /\b(?:PASSWORD|IDENTIFIED[ \t]+BY|ConvertTo-SecureString(?:[ \t]+-String)?)[ \t]+(?:"([^"\n]{4,})"|'([^'\n]{4,})')/gi;

/** `the password is hunter2`, `my password's hunter2`, and `password hunter2` in a .netrc */
const PROSE =
  /\b(?:(?:password|passphrase|passcode|pwd|api key|secret key|access key|token)(?:[ \t]+(?:is|was|to)|['’]s)[ \t]*:?|(?:password|passwd|passphrase))[ \t]+["'`]?([^\s"'`]{6,})/gi;

/** `token is base64-encoded` names a format, not a token. */
const FORMAT_WORD = /^(?:base64|base32|sha-?\d+|md5|utf-?8|oauth2?|rfc|x509|http)/i;

interface Value {
  readonly text: string;
  readonly start: number;
  readonly quoted: boolean;
}

/** Whitespace before the name, and what an env file, a shell script or a diff puts there. */
const LINE_START = /^[+>-]?\s*(?:export\s+|set\s+|ENV\s+|-\s+)?$/;

function styleOf(before: string, separator: string): Style {
  if (/[?&;]$/.test(before)) return 'query';
  if (!LINE_START.test(before)) return 'code';
  if (separator === '=') return 'env';
  return /^:[ \t]/.test(separator) ? 'yaml' : 'code';
}

function readBare(text: string, from: number, style: Style): string | null {
  const read = (pattern: RegExp): string | null => {
    pattern.lastIndex = from;
    return pattern.exec(text)?.[0] ?? null;
  };

  if (style === 'env') return read(ENV_LINE);
  if (style === 'query') return read(QUERY);

  const bare = read(BARE);
  if (style !== 'yaml' || bare === null || !hasLettersAndDigits(bare)) return bare;
  return read(YAML_LINE)?.replace(/[,;]$/, '') ?? bare;
}

function readValue(text: string, from: number, style: Style): Value | null {
  ESCAPED_QUOTED.lastIndex = from;
  const escaped = ESCAPED_QUOTED.exec(text);
  if (escaped?.[2] !== undefined) {
    return {
      text: escaped[2],
      start: from + escaped[0].length - escaped[2].length,
      quoted: true,
    };
  }

  QUOTED.lastIndex = from;
  const quoted = QUOTED.exec(text);
  if (quoted?.[2] !== undefined) return { text: quoted[2], start: from + 1, quoted: true };

  const bare = readBare(text, from, style);
  if (bare === null || /^["'`]/.test(bare)) return null;
  return { text: bare, start: from, quoted: false };
}

/** Whether a bare value next to a secret-sounding name is really a value. */
function isBareSecret(value: string, next: string, spaced: boolean): boolean {
  if (value.length < 6) return false;
  // Six and seven character values are more often identifiers.
  if (value.length < 8 && !hasLettersAndDigits(value)) return false;
  if (next === '(' || isCodeReference(value.replace(/[,;)]+$/, ''))) return false;

  // `password = user_password`, or an argument in a call.
  const codeAround = spaced || /[,;)]/.test(next);
  return !(codeAround && /^[a-z_]+$/.test(value) && value.includes('_'));
}

export const passwordAssignmentDetector: Detector = {
  id: 'password-assignment',
  name: 'Assigned secret',
  category: 'credential',
  severity: 'high',
  description: 'Secrets assigned to a password- or key-shaped name.',

  detect({ text }) {
    const findings: Finding[] = [];
    const seen = new Set<number>();

    const push = (value: string, start: number, confidence: number, evidence: string): void => {
      // `--password hunter2` is both an option and, read as a sentence, prose.
      if (seen.has(start)) return;
      // The connection string detector takes these apart, which keeps them readable.
      if (isPlaceholder(value) || DATABASE_SCHEME.test(value)) return;

      seen.add(start);
      findings.push({
        detectorId: 'password-assignment',
        category: 'credential',
        severity: 'high',
        confidence,
        span: { start, end: start + value.length },
        label: 'Assigned secret',
        evidence: [evidence],
        redaction: { placeholder: 'SECRET' },
      });
    };

    /** A match whose value is the last thing in it, bar one closing character. */
    const pushLast = (
      match: RegExpExecArray,
      name: string,
      groups: readonly number[],
      strong = true,
    ): void => {
      const group = groups.find((g) => match[g] !== undefined);
      const value = group === undefined ? undefined : match[group];
      if (value === undefined || (!strong && !looksGenerated(value))) return;
      const start = match.index + match[0].lastIndexOf(value);
      push(value, start, 0.85, `Given as the value of ${name}`);
    };

    const isSecretName = (name: string): boolean =>
      (SECRET_NAME.test(name) || TOKEN_NAME.test(name)) && !DESCRIBES_A_SECRET.test(name);

    ASSIGNMENT.lastIndex = 0;
    for (let match = ASSIGNMENT.exec(text); match !== null; match = ASSIGNMENT.exec(text)) {
      const [whole, name = ''] = match;
      const valueStart = match.index + whole.length;
      const strong = SECRET_NAME.test(name);
      // Carry on from the value, not from after it: `URL=https://x?api_key=…`
      // has a second assignment inside the first one's value.
      ASSIGNMENT.lastIndex = valueStart;
      if (!isSecretName(name)) continue;

      // A short window, since searching back for the line start from every match
      // is quadratic when the whole paste is one line.
      const nearby = text.slice(Math.max(0, match.index - 60), match.index);
      const before = nearby.slice(nearby.lastIndexOf('\n') + 1);
      const style = styleOf(before, whole.slice(name.length));

      const value = readValue(text, valueStart, style);
      if (value === null) continue;

      const secret = value.text;

      if (!value.quoted) {
        const end = value.start + secret.length;
        const next = text[end] ?? '';
        // `invalid api_key: expected string` is a message, not an assignment.
        if (/^[a-z]{1,10}$/.test(secret) && /^[ \t]+[a-z]/.test(text.slice(end, end + 10)))
          continue;
        const spaced = style === 'code' && /\s[:=]+\s*$/.test(whole);
        // `Second pass: concatenate`
        if (/^pass$/i.test(name) && !/\d/.test(secret)) continue;
        if (!isBareSecret(secret, next, spaced)) continue;
      }
      if (!strong && !looksGenerated(secret)) continue;

      push(
        secret,
        value.start,
        value.quoted ? 0.9 : 0.75,
        `Assigned to a name matching a secret: ${name}`,
      );
      ASSIGNMENT.lastIndex = value.start + secret.length;
    }

    for (const match of text.matchAll(TERRAFORM_DEFAULT)) {
      if (isSecretName(match[1] ?? ''))
        pushLast(match, `variable "${match[1] ?? ''}"`, [2], SECRET_NAME.test(match[1] ?? ''));
    }

    for (const match of text.matchAll(NAME_VALUE)) {
      if (isSecretName(match[1] ?? ''))
        pushLast(match, match[1] ?? '', [2, 3, 4], SECRET_NAME.test(match[1] ?? ''));
    }

    for (const match of text.matchAll(XML_ELEMENT)) {
      const [whole, name = '', value = ''] = match;
      if (!isSecretName(name)) continue;
      // Before the closing tag, which repeats the name.
      const start = match.index + whole.length - `</${name}>`.length - value.length;
      push(value, start, 0.85, `Content of a <${name}> element`);
    }

    for (const match of text.matchAll(CLI_FLAG)) {
      const bare = match[4];
      if (bare !== undefined && !/\d/.test(bare)) continue;
      pushLast(match, `the --${match[1] ?? 'password'} option`, [2, 3, 4]);
    }

    for (const pattern of [MYSQL_FLAG, SSHPASS_FLAG]) {
      for (const match of text.matchAll(pattern)) pushLast(match, 'the -p option', [1, 2, 3]);
    }

    for (const match of text.matchAll(NAME_ARGUMENT)) {
      if (isSecretName(match[2] ?? ''))
        pushLast(match, match[2] ?? '', [3, 4], SECRET_NAME.test(match[2] ?? ''));
    }

    for (const match of text.matchAll(KEYWORD_VALUE)) {
      pushLast(match, 'a password keyword', [1, 2]);
    }

    for (const match of text.matchAll(PROSE)) {
      const value = (match[1] ?? '').replace(/[.,;:!?)\]]+$/, '');
      if (value.length < 6 || !hasLettersAndDigits(value) || FORMAT_WORD.test(value)) continue;
      const start = match.index + match[0].lastIndexOf(match[1] ?? '');
      push(value, start, 0.7, 'Follows a sentence giving a password');
    }

    return findings;
  },
};
