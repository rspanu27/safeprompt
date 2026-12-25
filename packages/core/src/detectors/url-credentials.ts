import type { Detector, Finding } from '../types';
import { DATABASE_SCHEME } from './database-url';
import { isPlaceholder } from './shared/placeholders';
import { looksGenerated } from './shared/values';

/**
 * `scheme://user:password@host`. The password may contain `@`, so it runs to
 * the last one before the path.
 */
const URL_PASSWORD =
  /(?<![\w+.-])([a-z][a-z0-9+.-]{1,20}:\/\/)([^\s/?#:@"'`<>]{0,200}):([^\s/?#"'`<>]{1,300})@(?=[\w[$])/gi;

/** `https://token@host`, the form git hosts accept a token in. */
const URL_TOKEN = /(?<![\w+.-])[a-z][a-z0-9+.-]{1,20}:\/\/([^\s/?#:@"'`<>]{16,300})@([\w.-]+)/gi;

/** A Sentry DSN has this shape, but its key is public and ships in every client. */
const PUBLIC_KEY_HOST = /(?:^|\.)sentry\.io$/i;

const BEARER = /\bBearer[ \t]+([A-Za-z0-9._~+/-]{16,}={0,2})/gi;

/** Basic is only looked for in a header, since the word turns up everywhere. */
const AUTHORIZATION =
  /\bAuthorization\\*["']?[ \t]*[:=,][ \t]*\\*["'`]?(?:Basic|Token|ApiKey|Digest|Negotiate)[ \t]+([A-Za-z0-9._~+/-]{8,}={0,2})/gi;

/** `curl -u user:password` */
const CURL_USER =
  /\bcurl\b[^\n]{0,400}?[ \t](?:-u|--user)[ \t]*["']?[^\s:"']{1,100}:([^\s"']{3,})/g;

export const urlCredentialsDetector: Detector = {
  id: 'url-credentials',
  name: 'Login in a URL or header',
  category: 'credential',
  severity: 'high',
  description: 'Passwords in URLs, and tokens sent in an Authorization header.',

  detect({ text }) {
    const findings: Finding[] = [];

    const push = (
      value: string,
      start: number,
      label: string,
      placeholder: string,
      evidence: string,
    ): void => {
      if (isPlaceholder(value)) return;
      findings.push({
        detectorId: 'url-credentials',
        category: 'credential',
        severity: 'high',
        confidence: 0.9,
        span: { start, end: start + value.length },
        label,
        evidence: [evidence],
        redaction: { placeholder },
      });
    };

    for (const match of text.matchAll(URL_PASSWORD)) {
      const [, scheme = '', user = '', password = ''] = match;
      if (DATABASE_SCHEME.test(scheme)) continue;
      const start = match.index + scheme.length + user.length + 1;
      push(password, start, 'Password in a URL', 'URL_PASSWORD', 'Between the user and the host');
    }

    for (const match of text.matchAll(URL_TOKEN)) {
      const [whole, token = '', host = ''] = match;
      if (DATABASE_SCHEME.test(whole) || PUBLIC_KEY_HOST.test(host)) continue;
      if (!looksGenerated(token, 16)) continue;
      const start = match.index + whole.length - host.length - 1 - token.length;
      push(token, start, 'Token in a URL', 'URL_TOKEN', 'Given as the user of a URL');
    }

    for (const match of text.matchAll(BEARER)) {
      const value = match[1] ?? '';
      if (!/\d/.test(value)) continue;
      const start = match.index + match[0].length - value.length;
      push(value, start, 'Bearer token', 'BEARER_TOKEN', 'Follows the word Bearer');
    }

    for (const match of text.matchAll(AUTHORIZATION)) {
      const value = match[1] ?? '';
      const start = match.index + match[0].length - value.length;
      push(value, start, 'Authorization header', 'AUTH_HEADER', 'Sent in an Authorization header');
    }

    for (const match of text.matchAll(CURL_USER)) {
      const value = match[1] ?? '';
      const start = match.index + match[0].length - value.length;
      push(value, start, 'Password in a command', 'PASSWORD', 'Given to curl as user:password');
    }

    return findings;
  },
};
