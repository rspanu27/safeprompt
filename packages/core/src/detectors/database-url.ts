import type { Detector, Finding, Severity } from '../types';
import { isPlaceholder, isStandIn } from './shared/placeholders';

const SCHEMES = [
  'postgres',
  'postgresql',
  'mysql',
  'mariadb',
  'mongodb\\+srv',
  'mongodb',
  'redis',
  'rediss',
  'amqps',
  'amqp',
  'mssql',
  'sqlserver',
  'clickhouse',
];

/** Matches the scheme of a connection string, for detectors that leave these alone. */
export const DATABASE_SCHEME = new RegExp(`^(?:jdbc:)?(?:${SCHEMES.join('|')})://`, 'i');

/** The lookbehind stops `https://host/v1/postgres://x` matching inside a path. */
const CANDIDATE = new RegExp(`(?<![\\w/.-])(?:${SCHEMES.join('|')})://[^\\s"'\`<>]+`, 'gi');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

/** `?password=…`, and the `;password=…` form SQL Server uses. */
const PARAMETER = /[?&;]([A-Za-z_.-]{1,40})=([^&;#\s]+)/g;
const PASSWORD_PARAMETER = /^(?:password|passwd|pwd|pass|sslpassword|authtoken|auth_token)$/i;
const USER_PARAMETER = /^(?:user|username|uid)$/i;

interface Component {
  readonly value: string;
  readonly start: number;
  readonly label: string;
  readonly placeholder: string;
  readonly severity: Severity;
}

/** `${DB_USER:-app}` as a user or host is part of a template, whatever its default. */
const isTemplate = (value: string): boolean => /\$\{[^}]*\}/.test(value);

/**
 * Where the user and password end, or -1 if there are none.
 *
 * A `/` in a password should be percent-encoded and often isn't, so stopping at
 * the first `/` would read `svc:Hq7` in `svc:Hq7/Kd0@host` as a host and leave
 * the rest of the password in the text. No host or database name contains `@`,
 * so the last one before the query is the separator.
 */
function userInfoEnd(rest: string): number {
  const query = rest.indexOf('?');
  const at = rest.lastIndexOf('@', query === -1 ? rest.length : query);
  if (at !== -1) return at;

  // `svc:p?ss@host`: what follows the colon isn't a port, so it is a password.
  const authority = /^[^/?#]*/.exec(rest)?.[0] ?? '';
  const colon = authority.indexOf(':');
  if (colon === -1 || /^\d*$/.test(authority.slice(colon + 1))) return -1;
  return rest.lastIndexOf('@');
}

/** The colon between user and password, skipping one inside `${USER:-app}`. */
function passwordColon(userInfo: string): number {
  let depth = 0;
  for (let i = 0; i < userInfo.length; i += 1) {
    const char = userInfo[i];
    if (char === '{') depth += 1;
    else if (char === '}') depth -= 1;
    else if (char === ':' && depth <= 0) return i;
  }
  return -1;
}

/**
 * Split a connection string into its parts.
 *
 * Parsed by hand because `URL` is only in the DOM type definitions, which this
 * package is compiled without. Parsing it here also gives the character offsets
 * of each part directly, which redaction needs.
 */
function parse(url: string, offset: number): { components: Component[]; host: string } {
  const bodyStart = url.indexOf('://') + 3;
  const rest = url.slice(bodyStart);
  const components: Component[] = [];

  const add = (
    value: string,
    start: number,
    label: string,
    placeholder: string,
    severity: Severity,
  ): void => {
    if (value.length > 0) {
      components.push({ value, start: offset + bodyStart + start, label, placeholder, severity });
    }
  };

  const at = userInfoEnd(rest);
  if (at !== -1) {
    const userInfo = rest.slice(0, at);
    const colon = passwordColon(userInfo);
    const user = colon === -1 ? userInfo : userInfo.slice(0, colon);

    add(user, 0, 'Database username', 'DB_USER', 'medium');
    if (colon !== -1) {
      add(userInfo.slice(colon + 1), colon + 1, 'Database password', 'DB_PASSWORD', 'critical');
    }
  }

  const hostStart = at + 1;
  const hostPort = /^[^/?#;]*/.exec(rest.slice(hostStart))?.[0] ?? '';

  // Port stays visible: it carries no secret and keeps the output readable.
  const portColon = hostPort.lastIndexOf(':');
  const hasPort = portColon !== -1 && /^\d+$/.test(hostPort.slice(portColon + 1));
  const host = hasPort ? hostPort.slice(0, portColon) : hostPort;
  add(host, hostStart, 'Database host', 'DB_HOST', 'medium');

  const pathStart = hostStart + hostPort.length;
  const path = rest.slice(pathStart);
  const database = /^\/([^/?#;]+)/.exec(path)?.[1];
  // A bare number is a Redis database index, not a name worth hiding.
  if (database !== undefined && !/^\d+$/.test(database)) {
    add(database, pathStart + 1, 'Database name', 'DB_NAME', 'low');
  }

  for (const match of path.matchAll(PARAMETER)) {
    const [whole, name = '', value = ''] = match;
    const start = pathStart + match.index + whole.length - value.length;
    if (PASSWORD_PARAMETER.test(name)) {
      add(value, start, 'Database password', 'DB_PASSWORD', 'critical');
    } else if (USER_PARAMETER.test(name)) {
      add(value, start, 'Database username', 'DB_USER', 'medium');
    }
  }

  return { components, host };
}

export const databaseUrlDetector: Detector = {
  id: 'database-url',
  name: 'Database connection string',
  category: 'credential',
  severity: 'critical',
  description: 'Database connection strings, redacted component by component.',

  detect({ text }) {
    const findings: Finding[] = [];

    for (const match of text.matchAll(CANDIDATE)) {
      // Punctuation from the sentence or code around it, not part of the URL.
      const value = match[0].replace(/[)\],;.]+$/, '');
      const parsed = parse(value, match.index);

      const components = parsed.components.filter((c) =>
        c.placeholder === 'DB_PASSWORD'
          ? !isPlaceholder(c.value)
          : !isStandIn(c.value) && !isTemplate(c.value),
      );
      const hasCredentials = components.some((c) => c.placeholder === 'DB_PASSWORD');

      // `postgres://user:password@localhost/mydb` is in every README. Without a
      // real credential, a local host makes the whole string uninteresting.
      if (!hasCredentials && LOCAL_HOSTS.has(parsed.host.toLowerCase())) continue;

      for (const component of components) {
        findings.push({
          detectorId: 'database-url',
          category: 'credential',
          severity: component.severity,
          confidence: 0.95,
          span: { start: component.start, end: component.start + component.value.length },
          label: component.label,
          evidence: ['Component of a database connection string'],
          redaction: { placeholder: component.placeholder },
        });
      }
    }

    return findings;
  },
};
