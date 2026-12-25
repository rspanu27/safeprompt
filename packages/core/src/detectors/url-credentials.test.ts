import { describe, expect, it } from 'vitest';
import { urlCredentialsDetector } from './url-credentials';

const values = (text: string) =>
  urlCredentialsDetector
    .detect({ text, context: 'plain-text' })
    .map((f) => text.slice(f.span.start, f.span.end));

describe('urlCredentialsDetector', () => {
  it('finds the password in a URL and leaves the rest readable', () => {
    expect(values('git clone https://deploy:Hq7Kd0Lm@git.acme.io/app.git')).toEqual(['Hq7Kd0Lm']);
    expect(values('ftp://backup:Hq7Kd0@files.acme.io')).toEqual(['Hq7Kd0']);
    expect(values('smtp://mailer:Hq7@Kd0@mail.acme.io:587')).toEqual(['Hq7@Kd0']);
  });

  it('finds a token used as the user', () => {
    expect(values('https://Zk3Rw8Tn5Yb2Hc7Jd4Lf@git.acme.io/app.git')).toEqual([
      'Zk3Rw8Tn5Yb2Hc7Jd4Lf',
    ]);
  });

  it('finds bearer tokens and authorization headers', () => {
    expect(values('Authorization: Bearer Zk3Rw8Tn5Yb2Hc7Jd4Lf')).toEqual(['Zk3Rw8Tn5Yb2Hc7Jd4Lf']);
    expect(values('-H "Authorization: Basic ZGVwbG95OkhxN0tkMA=="')).toEqual([
      'ZGVwbG95OkhxN0tkMA==',
    ]);
    expect(values('{"Authorization": "Token Zk3Rw8Tn5Yb2"}')).toEqual(['Zk3Rw8Tn5Yb2']);
  });

  it('finds the password given to curl', () => {
    expect(values('curl -s -u deploy:Hq7Kd0Lm https://api.acme.io')).toEqual(['Hq7Kd0Lm']);
  });

  it('leaves connection strings to their own detector', () => {
    expect(values('postgres://svc:Hq7Kd0Lm@db.acme.io/orders')).toEqual([]);
  });

  it('ignores ordinary URLs, ports, scoped packages and placeholders', () => {
    for (const text of [
      'http://localhost:3000/a@b',
      'https://acme.io:8443/@scope/package@1.2.3',
      'https://user:password@acme.io',
      'https://<user>:<password>@acme.io',
      'https://medium.com/@someone/a-post',
      'git@github.com:acme/api.git',
      'Authorization: Bearer <your-token>',
      'Authorization: Bearer ${ACCESS_TOKEN}',
      'the bearer of this letter',
      'https://3f9a1c7e5b2d4860a1b2c3d4e5f60718@o12345.ingest.sentry.io/678',
    ]) {
      expect(values(text), text).toEqual([]);
    }
  });
});
