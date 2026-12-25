import type { Sample } from './types';

const JWT_HS256 =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4ifQ.TJVA95OrM7E2cBab30RMHrHDcEfxjoYZgeFONFh7HgQ';
const JWT_RS256 =
  'eyJhbGciOiJSUzI1NiIsImtpZCI6ImFiYzEyMyJ9.eyJpc3MiOiJhY21lIiwiZXhwIjoxNzAwMDAwMDAwfQ.QWJjRGVmR2hJaktsTW5PcFFyU3RVdld4WXpBYkNkRWZHaElqS2xNbk9wUXI';

const RSA_KEY = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'MIIEowIBAAKCAQEAx4fmHy6Yw1kQ0nFvKPRlpVvFQ2mZ8kXqL3nT7bJcYdWwGpAs',
  'RtZvNhKuEiMoPqLsXyBcDfGhJkLmNpQrStUvWxYzAbCdEfGhIjKlMnOpQrStUvWx',
  'YzAbCdEfGhIjKlMnOpQrStUvWxYzAbCdEfGhIjKlMnOpQrStUvWxYzAbCdEfGhIj',
  '-----END RSA PRIVATE KEY-----',
].join('\n');

const OPENSSH_KEY = [
  '-----BEGIN OPENSSH PRIVATE KEY-----',
  'b3BlbnNzaC1rZXktdjEAAAAABG5vbmUAAAAEbm9uZQAAAAAAAAABAAABlwAAAAdz',
  'c2gtcn NhAAAAAwEAAQAAAYEAvBnQ2xMZ1kQ0nFvKPRlpVvFQ2mZ8kXqL3nT7bJcY',
  '-----END OPENSSH PRIVATE KEY-----',
].join('\n');

export const POSITIVES: readonly Sample[] = [
  {
    id: 'pos-env-file',
    text: [
      'DATABASE_URL=postgres://svc_orders:Hq7Kd0Lm2Pn9@db-prod-01.internal:5432/orders',
      'REDIS_URL=redis://cache-02.internal:6379/1',
      'STRIPE_SECRET_KEY=sk_live_51H8xQ2KdLmNpQrStUvWx',
      'SENTRY_DSN=https://abc123@o12345.ingest.sentry.io/678',
    ].join('\n'),
    expected: [
      { detectorId: 'database-url', value: 'svc_orders' },
      { detectorId: 'database-url', value: 'Hq7Kd0Lm2Pn9' },
      { detectorId: 'database-url', value: 'db-prod-01.internal' },
      { detectorId: 'database-url', value: 'orders' },
      { detectorId: 'database-url', value: 'cache-02.internal' },
      { detectorId: 'cloud-token', value: 'sk_live_51H8xQ2KdLmNpQrStUvWx' },
      { detectorId: 'password-assignment', value: 'sk_live_51H8xQ2KdLmNpQrStUvWx' },
      { detectorId: 'internal-hostname', value: 'db-prod-01.internal' },
      { detectorId: 'internal-hostname', value: 'cache-02.internal' },
    ],
    note: 'The archetypal paste: a whole .env file.',
  },
  {
    id: 'pos-aws-credentials-file',
    text: [
      '[default]',
      'aws_access_key_id = AKIA2E0RZXQ7MLPKWV3B',
      'aws_secret_access_key = wJalrXUtnFEMI4K7MDENGbPxRfiCYbMh2QwErTyU',
      'region = eu-west-1',
    ].join('\n'),
    expected: [
      { detectorId: 'cloud-token', value: 'AKIA2E0RZXQ7MLPKWV3B' },
      { detectorId: 'password-assignment', value: 'AKIA2E0RZXQ7MLPKWV3B' },
      {
        detectorId: 'password-assignment',
        value: 'wJalrXUtnFEMI4K7MDENGbPxRfiCYbMh2QwErTyU',
      },
    ],
  },
  {
    id: 'pos-rsa-private-key',
    text: `Here's the deploy key that stopped working:\n\n${RSA_KEY}\n`,
    expected: [{ detectorId: 'private-key', value: RSA_KEY }],
  },
  {
    id: 'pos-openssh-private-key',
    text: OPENSSH_KEY,
    expected: [{ detectorId: 'private-key', value: OPENSSH_KEY }],
  },
  {
    id: 'pos-truncated-private-key',
    text: '-----BEGIN EC PRIVATE KEY-----\nMHcCAQEEIJ8Xy2K4mNpQrStUvWxYzAbCdEfGh',
    expected: [
      {
        detectorId: 'private-key',
        value: '-----BEGIN EC PRIVATE KEY-----\nMHcCAQEEIJ8Xy2K4mNpQrStUvWxYzAbCdEfGh',
      },
    ],
    note: 'Truncated pastes are common and still leak most of the key.',
  },
  {
    id: 'pos-jwt-authorization-header',
    text: `curl -H "Authorization: Bearer ${JWT_HS256}" https://api.acme.io/v1/orders`,
    expected: [
      { detectorId: 'jwt', value: JWT_HS256 },
      { detectorId: 'url-credentials', value: JWT_HS256 },
    ],
  },
  {
    id: 'pos-jwt-in-json',
    text: `{"access_token": "${JWT_RS256}", "expires_in": 3600}`,
    expected: [
      { detectorId: 'jwt', value: JWT_RS256 },
      { detectorId: 'password-assignment', value: JWT_RS256 },
    ],
  },
  {
    id: 'pos-github-token',
    text: 'git remote set-url origin https://ghp_16C7e42F292c6912E7710c838347Ae178B4a@github.com/acme/api.git',
    expected: [
      { detectorId: 'cloud-token', value: 'ghp_16C7e42F292c6912E7710c838347Ae178B4a' },
      { detectorId: 'url-credentials', value: 'ghp_16C7e42F292c6912E7710c838347Ae178B4a' },
    ],
  },
  {
    id: 'pos-slack-token',
    text: 'SLACK_BOT_TOKEN=xoxb-2451234567-2451234567-AbCdEfGhIjKlMnOpQrStUvWx',
    expected: [
      { detectorId: 'cloud-token', value: 'xoxb-2451234567-2451234567-AbCdEfGhIjKlMnOpQrStUvWx' },
      {
        detectorId: 'password-assignment',
        value: 'xoxb-2451234567-2451234567-AbCdEfGhIjKlMnOpQrStUvWx',
      },
    ],
  },
  {
    id: 'pos-openai-key',
    text: 'client = OpenAI(api_key="sk-proj-9dKmNpQrStUvWxYzAbCdEfGhIjKlMnOpQrStUv")',
    expected: [
      { detectorId: 'cloud-token', value: 'sk-proj-9dKmNpQrStUvWxYzAbCdEfGhIjKlMnOpQrStUv' },
      {
        detectorId: 'password-assignment',
        value: 'sk-proj-9dKmNpQrStUvWxYzAbCdEfGhIjKlMnOpQrStUv',
      },
    ],
    note: 'Both detectors legitimately fire; resolution picks one at pipeline level.',
  },
  {
    id: 'pos-mongodb-srv',
    text: 'mongodb+srv://analytics:Rt4Yu8Iop2@cluster0.k3x9z.mongodb.net/events?retryWrites=true',
    expected: [
      { detectorId: 'database-url', value: 'analytics' },
      { detectorId: 'database-url', value: 'Rt4Yu8Iop2' },
      { detectorId: 'database-url', value: 'cluster0.k3x9z.mongodb.net' },
      { detectorId: 'database-url', value: 'events' },
    ],
  },
  {
    id: 'pos-mysql-with-private-host',
    text: 'mysql://root:Zx9Cv2Bn5M@10.0.4.17:3306/billing',
    expected: [
      { detectorId: 'database-url', value: 'root' },
      { detectorId: 'database-url', value: 'Zx9Cv2Bn5M' },
      { detectorId: 'database-url', value: '10.0.4.17' },
      { detectorId: 'database-url', value: 'billing' },
      { detectorId: 'private-ip', value: '10.0.4.17' },
    ],
  },
  {
    id: 'pos-python-config',
    text: [
      'DATABASES = {',
      '    "default": {',
      '        "USER": "app_rw",',
      '        "PASSWORD": "Jm3Kd8Ls0Qw7",',
      '        "HOST": "postgres.internal",',
      '    }',
      '}',
    ].join('\n'),
    expected: [
      { detectorId: 'password-assignment', value: 'Jm3Kd8Ls0Qw7' },
      { detectorId: 'internal-hostname', value: 'postgres.internal' },
    ],
  },
  {
    id: 'pos-yaml-secrets',
    text: [
      'apiVersion: v1',
      'kind: Secret',
      'stringData:',
      '  client_secret: 8f3a9c2e1b7d4f6a0e5c',
      '  api_key: live_Kd93Jf8sLq2mXnB4',
    ].join('\n'),
    expected: [
      { detectorId: 'password-assignment', value: '8f3a9c2e1b7d4f6a0e5c' },
      { detectorId: 'password-assignment', value: 'live_Kd93Jf8sLq2mXnB4' },
    ],
  },
  {
    id: 'pos-production-log',
    text: [
      '2026-03-02T11:04:19Z ERROR upstream 192.168.14.22 returned 503',
      '2026-03-02T11:04:19Z INFO  retrying via gateway.corp',
      '2026-03-02T11:04:20Z WARN  notifying oncall@acme.io',
    ].join('\n'),
    expected: [
      { detectorId: 'private-ip', value: '192.168.14.22' },
      { detectorId: 'internal-hostname', value: 'gateway.corp' },
      { detectorId: 'email', value: 'oncall@acme.io' },
    ],
  },
  {
    id: 'pos-kubernetes-service',
    text: 'upstream connect error to payments.default.svc.cluster.local:8080',
    expected: [{ detectorId: 'internal-hostname', value: 'payments.default.svc.cluster.local' }],
  },
  {
    id: 'pos-stack-trace-with-credentials',
    text: [
      'Traceback (most recent call last):',
      '  File "/srv/app/db.py", line 88, in connect',
      '    return psycopg2.connect("postgres://reporting:Vb6Nm1Qa4Z@warehouse.internal/analytics")',
      'psycopg2.OperationalError: FATAL: password authentication failed',
    ].join('\n'),
    expected: [
      { detectorId: 'database-url', value: 'reporting' },
      { detectorId: 'database-url', value: 'Vb6Nm1Qa4Z' },
      { detectorId: 'database-url', value: 'warehouse.internal' },
      { detectorId: 'database-url', value: 'analytics' },
      { detectorId: 'internal-hostname', value: 'warehouse.internal' },
    ],
  },
  {
    id: 'pos-multiple-emails',
    text: 'CC: alice.brown@acme.io, bob@partner.co.uk, carol+billing@acme.io',
    expected: [
      { detectorId: 'email', value: 'alice.brown@acme.io' },
      { detectorId: 'email', value: 'bob@partner.co.uk' },
      { detectorId: 'email', value: 'carol+billing@acme.io' },
    ],
  },
  {
    id: 'pos-private-ip-ranges',
    text: 'hosts: 10.2.0.9, 172.20.3.4, 192.168.0.11, 169.254.169.254',
    expected: [
      { detectorId: 'private-ip', value: '10.2.0.9' },
      { detectorId: 'private-ip', value: '172.20.3.4' },
      { detectorId: 'private-ip', value: '192.168.0.11' },
      { detectorId: 'private-ip', value: '169.254.169.254' },
    ],
    note: '169.254.169.254 is the cloud metadata endpoint.',
  },
  {
    id: 'pos-dotenv-mixed-case',
    text: 'db_password=Wq2Er4Ty6Ui8\nAPI_KEY=Zx3Cv5Bn7Mk9Qw1E',
    expected: [
      { detectorId: 'password-assignment', value: 'Wq2Er4Ty6Ui8' },
      { detectorId: 'password-assignment', value: 'Zx3Cv5Bn7Mk9Qw1E' },
    ],
  },
  {
    id: 'pos-terraform-variable',
    text: 'variable "db_password" {\n  default = "Pl0kMj9Nh8Bg7"\n}',
    expected: [{ detectorId: 'password-assignment', value: 'Pl0kMj9Nh8Bg7' }],
  },
  {
    id: 'pos-connection-string-in-prose',
    text: 'It works locally but not in staging: postgres://deploy:Ax7Sd2Fg5H@10.1.1.8:5432/staging',
    expected: [
      { detectorId: 'database-url', value: 'deploy' },
      { detectorId: 'database-url', value: 'Ax7Sd2Fg5H' },
      { detectorId: 'database-url', value: '10.1.1.8' },
      { detectorId: 'database-url', value: 'staging' },
      { detectorId: 'private-ip', value: '10.1.1.8' },
    ],
  },
  {
    id: 'pos-stripe-test-key',
    text: 'STRIPE_TEST_KEY=sk_test_51H8xQ2KdLmNpQrStUvWx',
    expected: [{ detectorId: 'cloud-token', value: 'sk_test_51H8xQ2KdLmNpQrStUvWx' }],
    note: 'Lower severity than a live key, but still a secret.',
  },
  {
    id: 'pos-gcp-maps-key',
    text: '<script src="https://maps.googleapis.com/maps/api/js?key=AIzaSyB7xQ2Lk9Vw4Tn8Rd3Hf6Jc1Mz5Gp0Ys2U"></script>',
    expected: [{ detectorId: 'cloud-token', value: 'AIzaSyB7xQ2Lk9Vw4Tn8Rd3Hf6Jc1Mz5Gp0Ys2U' }],
  },
  {
    id: 'pos-gitlab-npmrc',
    text: '//registry.npmjs.org/:_authToken=npm_Kd93Jf8sLq2mXnB4vC7zR1tY6uI0pOaS5dFg\nGITLAB=glpat-Zk3Rw8Tn5Yb2Hc7Jd4Lf',
    expected: [
      { detectorId: 'cloud-token', value: 'npm_Kd93Jf8sLq2mXnB4vC7zR1tY6uI0pOaS5dFg' },
      { detectorId: 'password-assignment', value: 'npm_Kd93Jf8sLq2mXnB4vC7zR1tY6uI0pOaS5dFg' },
      { detectorId: 'cloud-token', value: 'glpat-Zk3Rw8Tn5Yb2Hc7Jd4Lf' },
    ],
  },
  {
    id: 'pos-anthropic-key',
    text: 'client = Anthropic(api_key="sk-ant-api03-Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0Xe")',
    expected: [
      { detectorId: 'cloud-token', value: 'sk-ant-api03-Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0Xe' },
      { detectorId: 'password-assignment', value: 'sk-ant-api03-Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0Xe' },
    ],
  },
  {
    id: 'pos-slack-webhook',
    text: 'curl -X POST https://hooks.slack.com/services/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',
    expected: [
      { detectorId: 'cloud-token', value: 'T0AB12CD3/B0EF45GH6/Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6' },
    ],
  },
  {
    id: 'pos-azure-storage',
    text: 'DefaultEndpointsProtocol=https;AccountName=acmeprod;AccountKey=Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0XeAuGiKoEr3Ty8Ub5Ni2Wm7Qa4Sd9Fh1Jk6==;EndpointSuffix=core.windows.net',
    expected: [
      {
        detectorId: 'cloud-token',
        value: 'Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0XeAuGiKoEr3Ty8Ub5Ni2Wm7Qa4Sd9Fh1Jk6==',
      },
      {
        detectorId: 'password-assignment',
        value: 'Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0XeAuGiKoEr3Ty8Ub5Ni2Wm7Qa4Sd9Fh1Jk6==',
      },
    ],
  },
  {
    id: 'pos-https-basic-auth',
    text: 'git clone https://deploy:Hq7Kd0Lm2Pn9@git.acme.io/platform/api.git',
    expected: [{ detectorId: 'url-credentials', value: 'Hq7Kd0Lm2Pn9' }],
  },
  {
    id: 'pos-opaque-bearer',
    text: 'GET /v2/orders HTTP/1.1\nHost: api.acme.io\nAuthorization: Bearer 7f3Kd93Jf8sLq2mXnB4vC7zR1tY6',
    expected: [{ detectorId: 'url-credentials', value: '7f3Kd93Jf8sLq2mXnB4vC7zR1tY6' }],
  },
  {
    id: 'pos-basic-auth-header',
    text: 'fetch(url, { headers: { Authorization: "Basic ZGVwbG95OkhxN0tkMExtMlBuOQ==" } })',
    expected: [{ detectorId: 'url-credentials', value: 'ZGVwbG95OkhxN0tkMExtMlBuOQ==' }],
  },
  {
    id: 'pos-query-string-key',
    text: 'CALLBACK_URL=https://api.acme.io/v1/hooks?api_key=Kd93Jf8sLq2mXnB4&retry=3',
    expected: [{ detectorId: 'password-assignment', value: 'Kd93Jf8sLq2mXnB4' }],
  },
  {
    id: 'pos-password-in-db-query',
    text: 'spring.datasource.url=jdbc:postgresql://db.acme.io:5432/billing?user=svc_bill&password=Vb6Nm1Qa4Z',
    expected: [
      { detectorId: 'database-url', value: 'db.acme.io' },
      { detectorId: 'database-url', value: 'billing' },
      { detectorId: 'database-url', value: 'svc_bill' },
      { detectorId: 'database-url', value: 'Vb6Nm1Qa4Z' },
      { detectorId: 'password-assignment', value: 'Vb6Nm1Qa4Z' },
    ],
  },
  {
    id: 'pos-db-password-with-slash',
    text: 'postgres://svc:Hq7/Kd0Lm2@db.acme.io:5432/ledger',
    expected: [
      { detectorId: 'database-url', value: 'svc' },
      { detectorId: 'database-url', value: 'Hq7/Kd0Lm2' },
      { detectorId: 'database-url', value: 'db.acme.io' },
      { detectorId: 'database-url', value: 'ledger' },
    ],
    note: 'The slash should be percent-encoded and often is not.',
  },
  {
    id: 'pos-escaped-json',
    text: '{"body": "{\\"username\\": \\"svc\\", \\"password\\": \\"Rt4Yu8Iop2\\"}"}',
    expected: [{ detectorId: 'password-assignment', value: 'Rt4Yu8Iop2' }],
  },
  {
    id: 'pos-maven-settings',
    text: '<server>\n  <id>nexus</id>\n  <username>ci</username>\n  <password>Gh5Jk8Lm3Nb</password>\n</server>',
    expected: [{ detectorId: 'password-assignment', value: 'Gh5Jk8Lm3Nb' }],
  },
  {
    id: 'pos-cli-password',
    text: 'docker login registry.acme.io -u ci --password Ws4Ed6Rf8Tg',
    expected: [{ detectorId: 'password-assignment', value: 'Ws4Ed6Rf8Tg' }],
  },
  {
    id: 'pos-mysql-short-flag',
    text: 'mysqldump -h db.acme.io -u root -pZx9Cv2Bn5M billing > dump.sql',
    expected: [{ detectorId: 'password-assignment', value: 'Zx9Cv2Bn5M' }],
  },
  {
    id: 'pos-kubernetes-env',
    text: 'env:\n  - name: DB_PASSWORD\n    value: Pl0kMj9Nh8Bg7',
    expected: [{ detectorId: 'password-assignment', value: 'Pl0kMj9Nh8Bg7' }],
  },
  {
    id: 'pos-kubernetes-secret-base64',
    text: 'kind: Secret\ndata:\n  password: SHE3S2QwTG0yUG45',
    expected: [{ detectorId: 'password-assignment', value: 'SHE3S2QwTG0yUG45' }],
  },
  {
    id: 'pos-php-define',
    text: "define('DB_PASSWORD', 'Qw7Er9Ty2Ui4');",
    expected: [{ detectorId: 'password-assignment', value: 'Qw7Er9Ty2Ui4' }],
    note: 'WordPress configuration.',
  },
  {
    id: 'pos-netrc',
    text: 'machine api.acme.io\n  login deploy\n  password Bn4Mk7Lp2Oi9',
    expected: [{ detectorId: 'password-assignment', value: 'Bn4Mk7Lp2Oi9' }],
  },
  {
    id: 'pos-pgpass',
    text: 'db.acme.io:5432:orders:svc_orders:Hq7Kd0Lm2Pn9',
    expected: [{ detectorId: 'password-assignment', value: 'Hq7Kd0Lm2Pn9' }],
    note: 'Nothing in the line says which field is the password.',
  },
  {
    id: 'pos-powershell-securestring',
    text: '$p = ConvertTo-SecureString "Yh6Gt4Fr8De" -AsPlainText -Force',
    expected: [{ detectorId: 'password-assignment', value: 'Yh6Gt4Fr8De' }],
  },
  {
    id: 'pos-password-in-chat',
    text: 'hey the staging login is admin and the password is Tr8Vb2Nx6Kq, can you check why it 500s?',
    expected: [{ detectorId: 'password-assignment', value: 'Tr8Vb2Nx6Kq' }],
  },
  {
    id: 'pos-password-contraction',
    text: "my wifi password's correcthorse7battery btw",
    expected: [{ detectorId: 'password-assignment', value: 'correcthorse7battery' }],
    note: 'Informal wording.',
  },
  {
    id: 'pos-sql-create-user',
    text: "CREATE USER reporting WITH PASSWORD 'Mn3Bv6Cx9Za';",
    expected: [{ detectorId: 'password-assignment', value: 'Mn3Bv6Cx9Za' }],
  },
  {
    id: 'pos-credentials-csv',
    text: 'username,password\nalice,Hy7Uj3Ik8Ol\nbob,Gt5Fr2De9Sw',
    expected: [
      { detectorId: 'password-assignment', value: 'Hy7Uj3Ik8Ol' },
      { detectorId: 'password-assignment', value: 'Gt5Fr2De9Sw' },
    ],
    note: 'The name is in a header row, away from the values.',
  },
  {
    id: 'pos-card-and-iban',
    text: 'Refund to 4539 1488 0343 6467 failed, send it to NL91 ABNA 0417 1643 00 instead.',
    expected: [
      { detectorId: 'credit-card', value: '4539 1488 0343 6467' },
      { detectorId: 'iban', value: 'NL91 ABNA 0417 1643 00' },
    ],
  },
  {
    id: 'pos-support-ticket',
    text: 'Customer: Petra de Vries\nPhone: +31 6 18472953\nEmail: petra@devries.nl\nCard on file: 5425-2334-3010-9903',
    expected: [
      { detectorId: 'phone', value: '+31 6 18472953' },
      { detectorId: 'email', value: 'petra@devries.nl' },
      { detectorId: 'credit-card', value: '5425-2334-3010-9903' },
    ],
  },
  {
    id: 'pos-us-phone',
    text: 'Call Sam back on (415) 867-5309 before noon.',
    expected: [{ detectorId: 'phone', value: '(415) 867-5309' }],
  },
  {
    id: 'pos-unlabelled-national-phone',
    text: 'Sanne, 06 18472953, belt morgen terug',
    expected: [{ detectorId: 'phone', value: '06 18472953' }],
    note: 'A national number with nothing saying it is one.',
  },
  {
    id: 'pos-ipv6-ula',
    text: 'peer fd12:3456:789a:1::10 is unreachable from fe80::1ff:fe23:4567:890a',
    expected: [
      { detectorId: 'private-ip', value: 'fd12:3456:789a:1::10' },
      { detectorId: 'private-ip', value: 'fe80::1ff:fe23:4567:890a' },
    ],
  },
  {
    id: 'pos-jenkins-credentials',
    text: 'API_TOKEN: 11d0c7a4e8b25f6390a1c2d3e4f5061728\nJENKINS_USER: deploy',
    expected: [{ detectorId: 'password-assignment', value: '11d0c7a4e8b25f6390a1c2d3e4f5061728' }],
  },
  {
    id: 'pos-heroku-uuid-key',
    text: 'HEROKU_API_KEY=3f2504e0-4f89-41d3-9a0c-0305e82c3301',
    expected: [
      { detectorId: 'password-assignment', value: '3f2504e0-4f89-41d3-9a0c-0305e82c3301' },
    ],
  },
];
