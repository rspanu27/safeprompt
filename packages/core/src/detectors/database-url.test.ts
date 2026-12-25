import { describe, expect, it } from 'vitest';
import { databaseUrlDetector } from './database-url';
import { redact } from '../redaction/redact';
import { resolveOverlaps } from '../resolve/overlaps';

const detect = (text: string) => databaseUrlDetector.detect({ text, context: 'plain-text' });

function componentsOf(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const finding of detect(text)) {
    out[finding.redaction.placeholder] = text.slice(finding.span.start, finding.span.end);
  }
  return out;
}

describe('databaseUrlDetector', () => {
  it('splits a connection string into its parts', () => {
    const text = 'DATABASE_URL=postgres://admin:hunter2@db.internal:5432/production';

    expect(componentsOf(text)).toEqual({
      DB_USER: 'admin',
      DB_PASSWORD: 'hunter2',
      DB_HOST: 'db.internal',
      DB_NAME: 'production',
    });
  });

  it('redacts while preserving the structure of the string', () => {
    const text = 'postgres://admin:hunter2@db.internal:5432/production';
    const { text: redacted } = redact(text, resolveOverlaps(detect(text)));

    expect(redacted).toBe('postgres://[DB_USER_1]:[DB_PASSWORD_1]@[DB_HOST_1]:5432/[DB_NAME_1]');
  });

  it('rates the password critical and the database name low', () => {
    const findings = detect('mysql://root:s3cr3t@10.0.0.5/app');
    const password = findings.find((f) => f.redaction.placeholder === 'DB_PASSWORD');
    const name = findings.find((f) => f.redaction.placeholder === 'DB_NAME');

    expect(password?.severity).toBe('critical');
    expect(name?.severity).toBe('low');
  });

  it('handles a string with no credentials', () => {
    expect(componentsOf('mongodb://cluster.internal:27017/orders')).toEqual({
      DB_HOST: 'cluster.internal',
      DB_NAME: 'orders',
    });
  });

  it('handles mongodb+srv and a missing port', () => {
    expect(componentsOf('mongodb+srv://user:pw@cluster0.abcd.mongodb.net/test')).toMatchObject({
      DB_USER: 'user',
      DB_PASSWORD: 'pw',
      DB_HOST: 'cluster0.abcd.mongodb.net',
    });
  });

  it('keeps a password containing a colon intact', () => {
    expect(componentsOf('postgres://u:pa:ss@host/db')).toMatchObject({ DB_PASSWORD: 'pa:ss' });
  });

  it('keeps a password containing a slash, question mark or at sign together', () => {
    expect(componentsOf('postgres://svc:Hq7/Kd0@host:5432/db')).toEqual({
      DB_USER: 'svc',
      DB_PASSWORD: 'Hq7/Kd0',
      DB_HOST: 'host',
      DB_NAME: 'db',
    });
    expect(componentsOf('postgres://svc:Hq7?Kd0@host/db')).toMatchObject({
      DB_PASSWORD: 'Hq7?Kd0',
      DB_HOST: 'host',
    });
    expect(componentsOf('postgres://svc:Hq7@Kd0@host/db')).toMatchObject({
      DB_PASSWORD: 'Hq7@Kd0',
      DB_HOST: 'host',
    });
  });

  it('finds a user and password given as parameters', () => {
    expect(componentsOf('jdbc:postgresql://host/db?user=svc&password=Hq7Kd0&ssl=true')).toEqual({
      DB_USER: 'svc',
      DB_PASSWORD: 'Hq7Kd0',
      DB_HOST: 'host',
      DB_NAME: 'db',
    });
    expect(componentsOf('jdbc:sqlserver://host:1433;databaseName=x;password=Hq7Kd0')).toMatchObject(
      {
        DB_HOST: 'host',
        DB_PASSWORD: 'Hq7Kd0',
      },
    );
  });

  it('does not take an at sign in the query for the end of a password', () => {
    expect(componentsOf('postgres://db.acme.io:5432/app?owner=a@b')).toEqual({
      DB_HOST: 'db.acme.io',
      DB_NAME: 'app',
    });
  });

  it('leaves shell variables alone but flags a real default inside one', () => {
    expect(componentsOf('postgres://${DB_USER:-app}:${DB_PASS}@localhost/${DB:-app}')).toEqual({});
    expect(componentsOf('postgres://app:${DB_PASS:-Hq7Kd0Lm2}@localhost/db')).toMatchObject({
      DB_PASSWORD: '${DB_PASS:-Hq7Kd0Lm2}',
    });
  });

  it('leaves the punctuation around a connection string alone', () => {
    expect(componentsOf('(see postgres://u:Hq7Kd0@host/orders).')).toMatchObject({
      DB_NAME: 'orders',
    });
  });

  it('ignores an uncredentialed localhost string', () => {
    expect(detect('redis://localhost:6379/0')).toHaveLength(0);
    expect(detect('postgres://127.0.0.1:5432/dev')).toHaveLength(0);
  });

  it('still flags localhost when a password is attached', () => {
    expect(componentsOf('postgres://admin:hunter2@localhost:5432/dev')).toMatchObject({
      DB_PASSWORD: 'hunter2',
    });
  });

  it('ignores an http URL', () => {
    expect(detect('https://example.com/postgres')).toHaveLength(0);
  });
});
