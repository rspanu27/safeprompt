import { describe, expect, it } from 'vitest';
import { passwordAssignmentDetector } from './password-assignment';

const detect = (text: string) => passwordAssignmentDetector.detect({ text, context: 'plain-text' });

const values = (text: string) => detect(text).map((f) => text.slice(f.span.start, f.span.end));

describe('passwordAssignmentDetector', () => {
  it('spans the value, not the whole assignment', () => {
    expect(values('password = "Tr0ub4dor&3"')).toEqual(['Tr0ub4dor&3']);
  });

  it('handles env-file, YAML and single-quoted forms', () => {
    expect(values('DB_PASSWORD=sup3rs3cretvalue')).toEqual(['sup3rs3cretvalue']);
    expect(values('client_secret: 8f3a9c2e1b7d4f6a')).toEqual(['8f3a9c2e1b7d4f6a']);
    expect(values("api_key = 'live_9f8e7d6c5b4a'")).toEqual(['live_9f8e7d6c5b4a']);
  });

  it('is less confident about unquoted values', () => {
    const [quoted] = detect('password = "Tr0ub4dor&3"');
    const [bare] = detect('password=Tr0ub4dor3xyz');

    expect((bare?.confidence ?? 1) < (quoted?.confidence ?? 0)).toBe(true);
  });

  it('ignores documentation placeholders', () => {
    expect(detect('password = "your-password-here"')).toHaveLength(0);
    expect(detect('api_key = "<YOUR_API_KEY>"')).toHaveLength(0);
    expect(detect('password = "xxxxxxxxxx"')).toHaveLength(0);
    expect(detect('password = "changeme"')).toHaveLength(0);
  });

  it('ignores references to environment variables', () => {
    expect(detect('password = process.env.DB_PASSWORD')).toHaveLength(0);
    expect(detect('api_key = os.getenv("API_KEY")')).toHaveLength(0);
    expect(detect('password: ${DB_PASSWORD}')).toHaveLength(0);
  });

  it('ignores a short bare value, which is usually an identifier', () => {
    expect(detect('password = pw')).toHaveLength(0);
  });

  it('ignores prose containing the word password', () => {
    expect(detect('Reset your password if you think it leaked.')).toHaveLength(0);
  });

  it.each([
    ['escaped JSON', String.raw`"{\"password\": \"Hq7Kd0Lm\"}"`],
    ['XML', '<password>Hq7Kd0Lm</password>'],
    ['a command-line flag', 'deploy --password Hq7Kd0Lm --verbose'],
    ['a flag with an equals sign', 'deploy --db-password=Hq7Kd0Lm'],
    ['the MySQL short flag', 'mysql -u root -pHq7Kd0Lm orders'],
    ['sshpass', 'sshpass -p Hq7Kd0Lm ssh deploy@host'],
    ['Terraform', 'variable "db_password" {\n  default = "Hq7Kd0Lm"\n}'],
    ['a Kubernetes env entry', '- name: DB_PASSWORD\n  value: Hq7Kd0Lm'],
    ['prose', 'The password is Hq7Kd0Lm.'],
    ['a PHP constant', "define('DB_PASSWORD', 'Hq7Kd0Lm');"],
    ['SQL', "CREATE USER app WITH PASSWORD 'Hq7Kd0Lm';"],
    ['a .netrc file', 'machine acme.io login ci password Hq7Kd0Lm'],
    ['a contraction', "the password's Hq7Kd0Lm"],
    ['PowerShell', 'ConvertTo-SecureString "Hq7Kd0Lm" -AsPlainText'],
    ['a hash rocket', ":password => 'Hq7Kd0Lm'"],
    ['a quote that never closes', 'password = "Hq7Kd0Lm'],
    ['a six character value', 'PASSWORD=Hq7Kd0Lm'.slice(0, 15)],
  ])('finds the value in %s', (_, text) => {
    const [value] = values(text);
    expect('Hq7Kd0Lm'.startsWith(value ?? 'none')).toBe(true);
    expect(values(text)).toHaveLength(1);
  });

  it('finds a key inside an assigned URL without taking the rest of the query', () => {
    expect(values('CALLBACK=https://api.acme.io/v1?api_key=Hq7Kd0Lm2Pn9&page=2')).toEqual([
      'Hq7Kd0Lm2Pn9',
    ]);
  });

  it('takes the whole value of an env line, whatever characters it contains', () => {
    expect(values('DB_PASSWORD=Hq7,Kd0;Lm(2)')).toEqual(['Hq7,Kd0;Lm(2)']);
  });

  it('flags a token only when its value looks generated', () => {
    expect(values('TOKEN=Hq7Kd0Lm2Pn9xT4v')).toEqual(['Hq7Kd0Lm2Pn9xT4v']);
    expect(detect('token: identifier')).toHaveLength(0);
    expect(detect('nextToken = parser.advance')).toHaveLength(0);
  });

  it('ignores code that passes a secret around without containing it', () => {
    for (const code of [
      'password = getPassword()',
      'password: config.db.password,',
      'this.password = hashedPassword;',
      'connect(user=user, password=user_password)',
      'const apiKey = await vault.read(path)',
      'password: string;',
      'if (password === confirmPassword) return',
      'password_file: /run/secrets/db',
      'type ArrowToken = ArrowToken$1',
      'credentials: this.#request!.credentials',
      "fetch(url, { credentials: 'same-origin' })",
      'Second pass: concatenate the chunks',
      "new MissingToken('token', 'modifier keyword')",
      'POSTGRES_PASSWORD_FILE=/run/secrets/db_password',
      'invalid api_key: expected string',
      'choose a password between 8 and 64 characters',
      '    password=settings.DB_PASSWORD,',
      '    api_key=os.environ["API_KEY"],',
      '  password: z.string().min(8),',
      '  password: !isEmpty(password1),',
      '  secret: this.config.get("SECRET2"),',
      'token is base64-encoded',
    ]) {
      expect(values(code), code).toEqual([]);
    }
  });
});
