import { describe, expect, it } from 'vitest';
import { cloudTokenDetector } from './cloud-token';

const detect = (text: string) => cloudTokenDetector.detect({ text, context: 'plain-text' });
const labels = (text: string) => detect(text).map((f) => f.label);

describe('cloudTokenDetector', () => {
  it('identifies an AWS access key by prefix', () => {
    expect(labels('AWS_ACCESS_KEY_ID=AKIA2E0RZXQ7MLPKWV3B')).toEqual(['AWS access key ID']);
  });

  it('identifies GitHub, Slack and OpenAI tokens', () => {
    expect(labels('ghp_16C7e42F292c6912E7710c838347Ae178B4a')).toEqual(['GitHub token']);
    expect(labels('xoxb-2451234567-2451234567-AbCdEfGhIjKlMnOpQrStUvWx')).toEqual(['Slack token']);
    expect(labels(`sk-proj-${'B'.repeat(40)}`)).toEqual(['OpenAI API key']);
  });

  const S = 'Zk3Rw8Tn5Yb2Hc7Jd4Lf9Mg6Pq1Vs0XeAuGiKoEr3Ty8Ub5Ni2Wm7Qa4Sd9';

  it.each([
    ['GitLab token', `glpat-${S.slice(0, 20)}`],
    ['Anthropic API key', `sk-ant-api03-${S}`],
    ['Google API key', `AIza${S.slice(0, 35)}`],
    ['Google OAuth client secret', `GOCSPX-${S.slice(0, 28)}`],
    ['npm token', `npm_${S.slice(0, 36)}`],
    ['PyPI token', `pypi-AgEIcHlwaS5vcmc${S}`],
    ['Hugging Face token', `hf_${S.slice(0, 34)}`],
    ['Groq API key', `gsk_${S.slice(0, 52)}`],
    ['SendGrid API key', `SG.${S.slice(0, 22)}.${S.slice(0, 43)}`],
    ['Telegram bot token', `7103948265:AA${S.slice(0, 33)}`],
    ['Shopify token', `shpat_${'3f9a1c7e'.repeat(4)}`],
    ['Vault token', `hvs.${S.slice(0, 24)}`],
    ['OpenRouter API key', `sk-or-v1-${'3f9a1c7e'.repeat(8)}`],
  ])('identifies a %s', (label, token) => {
    const text = `use ${token} here`;
    const [finding, ...rest] = detect(text);

    expect(rest).toHaveLength(0);
    expect(finding?.label).toBe(label);
    expect(text.slice(finding?.span.start, finding?.span.end)).toBe(token);
  });

  it('spans only the secret part of a webhook, an Azure key and a signed URL', () => {
    const spans = (text: string) => detect(text).map((f) => text.slice(f.span.start, f.span.end));

    expect(spans(`https://hooks.slack.com/services/T0AB12CD3/B0EF45GH6/${S.slice(0, 24)}`)).toEqual(
      [`T0AB12CD3/B0EF45GH6/${S.slice(0, 24)}`],
    );
    expect(spans(`AccountName=acme;AccountKey=${S.slice(0, 58)}==;EndpointSuffix=x`)).toEqual([
      `${S.slice(0, 58)}==`,
    ]);
    expect(
      spans(`https://a.blob.core.windows.net/c?sv=2024&sig=${S.slice(0, 43)}%3D&se=1`),
    ).toEqual([`${S.slice(0, 43)}%3D`]);
  });

  it('ignores CSS classes and file names that start with sk-', () => {
    expect(detect('class="sk-loading-indicator-wrapper sk-three-bounce-container"')).toHaveLength(
      0,
    );
  });

  it('rates a Stripe live key above a test key', () => {
    const [live] = detect(`sk_live_${'4'.repeat(24)}`);
    const [test] = detect(`sk_test_${'4'.repeat(24)}`);

    expect(live?.severity).toBe('critical');
    expect(test?.severity).toBe('medium');
  });

  it('ignores Stripe publishable keys, which are meant to be public', () => {
    expect(detect(`pk_live_${'4'.repeat(24)}`)).toHaveLength(0);
  });

  it("ignores AWS's documented example key", () => {
    expect(detect('AWS_ACCESS_KEY_ID=AKIAIOSFODNN7EXAMPLE')).toHaveLength(0);
  });

  it('ignores a prefix of the wrong length', () => {
    expect(detect('AKIASHORT')).toHaveLength(0);
    expect(detect('ghp_tooshort')).toHaveLength(0);
  });

  it('ignores placeholder values in documentation', () => {
    expect(detect('token: ghp_your-token-here-xxxxxxxxxxxxxxxxxxx')).toHaveLength(0);
  });

  it('ignores a git commit hash', () => {
    expect(detect('commit 9f8c3b1d2e4a5f6b7c8d9e0f1a2b3c4d5e6f7a8b')).toHaveLength(0);
  });
});
