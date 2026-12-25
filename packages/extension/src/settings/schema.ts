import { allowlistPatternProblem } from '@safeprompt/core';
import { z } from 'zod';

export { SITES, type SiteId } from './sites';

const MAX_PATTERNS = 100;
const MAX_PATTERN_LENGTH = 200;

const severity = z.enum(['low', 'medium', 'high', 'critical']);

const categories = z.object({
  secret: z.boolean().catch(true),
  credential: z.boolean().catch(true),
  pii: z.boolean().catch(true),
  infrastructure: z.boolean().catch(true),
  diagnostic: z.boolean().catch(true),
});

const sites = z.object({
  chatgpt: z.boolean().catch(true),
  claude: z.boolean().catch(true),
  gemini: z.boolean().catch(true),
  copilot: z.boolean().catch(true),
  perplexity: z.boolean().catch(true),
  deepseek: z.boolean().catch(true),
});

export const DEFAULT_SETTINGS = {
  version: 1 as const,
  enabled: true,
  // A lone email address in prose is not worth interrupting a paste for. The
  // same address in a log is raised to medium by context, and is held.
  threshold: 'medium' as const,
  categories: {
    secret: true,
    credential: true,
    pii: true,
    infrastructure: true,
    diagnostic: true,
  },
  sites: {
    chatgpt: true,
    claude: true,
    gemini: true,
    copilot: true,
    perplexity: true,
    deepseek: true,
  },
  /** Check text files as well as pasted text. */
  files: true,
  /** Offer to fill in the real values when a reply with placeholders is copied. */
  restore: true,
  allowlist: [] as string[],
  history: true,
};

/**
 * Every field falls back to its default on its own.
 *
 * Stored settings can be written by an older version, edited by hand, or cut
 * short by a sync conflict. One bad field should cost the user that one field,
 * not reset everything they configured.
 */
export const settingsSchema = z
  .object({
    version: z.literal(1).catch(1),
    enabled: z.boolean().catch(DEFAULT_SETTINGS.enabled),
    threshold: severity.catch(DEFAULT_SETTINGS.threshold),
    categories: categories.catch(DEFAULT_SETTINGS.categories),
    sites: sites.catch(DEFAULT_SETTINGS.sites),
    files: z.boolean().catch(DEFAULT_SETTINGS.files),
    restore: z.boolean().catch(DEFAULT_SETTINGS.restore),
    allowlist: z.array(z.string().max(MAX_PATTERN_LENGTH)).max(MAX_PATTERNS).catch([]),
    history: z.boolean().catch(DEFAULT_SETTINGS.history),
  })
  .catch(DEFAULT_SETTINGS);

export type Settings = z.infer<typeof settingsSchema>;

export function parseSettings(raw: unknown): Settings {
  return settingsSchema.parse(raw ?? {});
}

/**
 * The settings with one more value on the allowlist, or null if it can't go
 * there: `*` would match more than the value itself, and going over a limit
 * would make the whole list invalid.
 */
export function withAllowed(settings: Settings, value: string): Settings | null {
  if (value.includes('*') || /[\r\n]/.test(value) || value !== value.trim()) return null;
  if (value.length > MAX_PATTERN_LENGTH || allowlistPatternProblem(value) !== null) return null;
  if (settings.allowlist.includes(value)) return settings;
  if (settings.allowlist.length >= MAX_PATTERNS) return null;
  return { ...settings, allowlist: [...settings.allowlist, value] };
}
