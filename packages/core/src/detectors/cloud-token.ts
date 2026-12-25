import type { Detector, Finding, Severity } from '../types';
import { isPlaceholder } from './shared/placeholders';

interface Rule {
  readonly pattern: RegExp;
  readonly label: string;
  readonly placeholder: string;
  readonly severity: Severity;
  readonly evidence: string;
}

/**
 * Provider tokens have a fixed prefix and length, so they can be matched much
 * more precisely than a generic "looks random" check. The prefix also says
 * which service the token belongs to.
 *
 * Where a rule captures a group, only the group is redacted.
 */
const RULES: readonly Rule[] = [
  {
    pattern: /\b(?:AKIA|ASIA|AIDA|AROA|AIPA|ANPA|ANVA|ABIA|ACCA)[A-Z0-9]{16}\b/g,
    label: 'AWS access key ID',
    placeholder: 'AWS_KEY',
    severity: 'high',
    evidence: 'AWS key prefix followed by 16 uppercase base36 characters',
  },
  {
    pattern: /\bgh[pousr]_[A-Za-z0-9]{36}\b/g,
    label: 'GitHub token',
    placeholder: 'GITHUB_TOKEN',
    severity: 'high',
    evidence: 'GitHub token prefix followed by 36 base62 characters',
  },
  {
    pattern: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/g,
    label: 'GitHub fine-grained token',
    placeholder: 'GITHUB_TOKEN',
    severity: 'high',
    evidence: 'GitHub fine-grained personal access token prefix',
  },
  {
    pattern: /\bgl(?:pat|dt|rt|ptt|cbt|soat)-[A-Za-z0-9_-]{20,}/g,
    label: 'GitLab token',
    placeholder: 'GITLAB_TOKEN',
    severity: 'high',
    evidence: 'GitLab token prefix',
  },
  {
    // Publishable pk_ keys are meant to be public, so they are not flagged.
    pattern: /\b[sr]k_live_[A-Za-z0-9]{16,}\b/g,
    label: 'Stripe live secret key',
    placeholder: 'STRIPE_KEY',
    severity: 'critical',
    evidence: 'Stripe live-mode secret key prefix',
  },
  {
    pattern: /\b[sr]k_test_[A-Za-z0-9]{16,}\b/g,
    label: 'Stripe test secret key',
    placeholder: 'STRIPE_KEY',
    severity: 'medium',
    evidence: 'Stripe test-mode secret key prefix',
  },
  {
    pattern: /\bwhsec_[A-Za-z0-9+/]{24,}={0,2}/g,
    label: 'Webhook signing secret',
    placeholder: 'WEBHOOK_SECRET',
    severity: 'high',
    evidence: 'Webhook signing secret prefix',
  },
  {
    pattern: /\b(?:xox[abeoprs]|xapp)-[A-Za-z0-9-]{10,}\b/g,
    label: 'Slack token',
    placeholder: 'SLACK_TOKEN',
    severity: 'high',
    evidence: 'Slack token prefix',
  },
  {
    pattern:
      /https:\/\/hooks\.slack\.com\/(?:services|workflows|triggers)\/([A-Za-z0-9]+(?:\/[A-Za-z0-9]+){2,})/g,
    label: 'Slack webhook',
    placeholder: 'SLACK_WEBHOOK',
    severity: 'high',
    evidence: 'Slack webhook address, which lets anyone post to the channel',
  },
  {
    pattern: /https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/(\d+\/[\w-]{40,})/g,
    label: 'Discord webhook',
    placeholder: 'DISCORD_WEBHOOK',
    severity: 'high',
    evidence: 'Discord webhook address, which lets anyone post to the channel',
  },
  {
    pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/g,
    label: 'Anthropic API key',
    placeholder: 'ANTHROPIC_KEY',
    severity: 'high',
    evidence: 'Anthropic secret key prefix',
  },
  {
    pattern: /\bsk-or-(?:v1-)?[A-Za-z0-9]{32,}\b/g,
    label: 'OpenRouter API key',
    placeholder: 'OPENROUTER_KEY',
    severity: 'high',
    evidence: 'OpenRouter secret key prefix',
  },
  {
    // The digit keeps CSS classes like `sk-loading-indicator-wrapper` out.
    pattern:
      /(?<![\w-])sk-(?!ant-|or-)(?:(?:proj|svcacct|admin)-|(?=[A-Za-z_-]*\d))[A-Za-z0-9_-]{20,}/g,
    label: 'OpenAI API key',
    placeholder: 'OPENAI_KEY',
    severity: 'high',
    evidence: 'OpenAI secret key prefix',
  },
  {
    pattern: /\bAIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g,
    label: 'Google API key',
    placeholder: 'GOOGLE_KEY',
    severity: 'high',
    evidence: 'Google API key prefix followed by 35 characters',
  },
  {
    pattern: /\bGOCSPX-[A-Za-z0-9_-]{28}(?![A-Za-z0-9_-])/g,
    label: 'Google OAuth client secret',
    placeholder: 'GOOGLE_SECRET',
    severity: 'high',
    evidence: 'Google OAuth client secret prefix',
  },
  {
    pattern: /\bya29\.[A-Za-z0-9_-]{20,}/g,
    label: 'Google access token',
    placeholder: 'GOOGLE_TOKEN',
    severity: 'high',
    evidence: 'Google OAuth access token prefix',
  },
  {
    pattern: /\bnpm_[A-Za-z0-9]{36}\b/g,
    label: 'npm token',
    placeholder: 'NPM_TOKEN',
    severity: 'high',
    evidence: 'npm token prefix followed by 36 characters',
  },
  {
    pattern: /\bpypi-[A-Za-z0-9_-]{50,}/g,
    label: 'PyPI token',
    placeholder: 'PYPI_TOKEN',
    severity: 'high',
    evidence: 'PyPI token prefix',
  },
  {
    pattern: /\bhf_[A-Za-z0-9]{30,}\b/g,
    label: 'Hugging Face token',
    placeholder: 'HF_TOKEN',
    severity: 'high',
    evidence: 'Hugging Face token prefix',
  },
  {
    pattern: /\bgsk_[A-Za-z0-9]{40,}\b/g,
    label: 'Groq API key',
    placeholder: 'GROQ_KEY',
    severity: 'high',
    evidence: 'Groq API key prefix',
  },
  {
    pattern: /\bSG\.[A-Za-z0-9_-]{16,32}\.[A-Za-z0-9_-]{16,64}(?![A-Za-z0-9_-])/g,
    label: 'SendGrid API key',
    placeholder: 'SENDGRID_KEY',
    severity: 'high',
    evidence: 'SendGrid key prefix and two-part structure',
  },
  {
    pattern: /\bSK[0-9a-f]{32}\b/g,
    label: 'Twilio API key',
    placeholder: 'TWILIO_KEY',
    severity: 'high',
    evidence: 'Twilio key prefix followed by 32 hex characters',
  },
  {
    pattern: /\b\d{8,10}:AA[A-Za-z0-9_-]{33}(?![A-Za-z0-9_-])/g,
    label: 'Telegram bot token',
    placeholder: 'TELEGRAM_TOKEN',
    severity: 'high',
    evidence: 'Telegram bot ID followed by its token',
  },
  {
    pattern: /\bdo[opr]_v1_[0-9a-f]{64}\b/g,
    label: 'DigitalOcean token',
    placeholder: 'DIGITALOCEAN_TOKEN',
    severity: 'high',
    evidence: 'DigitalOcean token prefix followed by 64 hex characters',
  },
  {
    pattern: /\bshp(?:at|ca|pa|ss)_[0-9a-fA-F]{32}\b/g,
    label: 'Shopify token',
    placeholder: 'SHOPIFY_TOKEN',
    severity: 'high',
    evidence: 'Shopify token prefix followed by 32 hex characters',
  },
  {
    pattern: /\bdckr_pat_[A-Za-z0-9_-]{20,}/g,
    label: 'Docker Hub token',
    placeholder: 'DOCKER_TOKEN',
    severity: 'high',
    evidence: 'Docker Hub access token prefix',
  },
  {
    pattern: /\bhv[sb]\.[A-Za-z0-9_-]{20,}/g,
    label: 'Vault token',
    placeholder: 'VAULT_TOKEN',
    severity: 'high',
    evidence: 'HashiCorp Vault token prefix',
  },
  {
    pattern: /\b(?:AccountKey|SharedAccessKey)=([A-Za-z0-9+/]{40,}={0,2})/g,
    label: 'Azure access key',
    placeholder: 'AZURE_KEY',
    severity: 'critical',
    evidence: 'Key field of an Azure connection string',
  },
  {
    pattern: /[?&]sig=([A-Za-z0-9%+/]{40,}={0,2})/g,
    label: 'Azure signed URL signature',
    placeholder: 'AZURE_SIGNATURE',
    severity: 'high',
    evidence: 'Signature of an Azure shared access URL',
  },
];

export const cloudTokenDetector: Detector = {
  id: 'cloud-token',
  name: 'API key or token',
  category: 'secret',
  severity: 'high',
  description: 'Provider-issued API keys and tokens identified by their prefix.',

  detect({ text }) {
    const findings: Finding[] = [];

    for (const rule of RULES) {
      for (const match of text.matchAll(rule.pattern)) {
        const value = match[1] ?? match[0];
        // Every captured group sits at the end of its pattern.
        const start = match.index + match[0].length - value.length;
        if (isPlaceholder(value)) continue;

        findings.push({
          detectorId: 'cloud-token',
          category: 'secret',
          severity: rule.severity,
          confidence: 0.97,
          span: { start, end: start + value.length },
          label: rule.label,
          evidence: [rule.evidence],
          redaction: { placeholder: rule.placeholder },
        });
      }
    }

    return findings;
  },
};
