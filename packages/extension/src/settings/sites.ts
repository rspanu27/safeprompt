/** Sites the extension runs on as soon as it is installed. */
export const DEFAULT_SITES = ['chatgpt', 'claude', 'gemini'] as const;

/**
 * Sites the user can add from the settings page.
 *
 * Their hosts are optional permissions. Listing them with the others would make
 * Chrome switch the extension off for everyone who already has it, until they
 * accept the wider access.
 */
export const OPTIONAL_SITES = ['copilot', 'perplexity', 'deepseek'] as const;

export const SITES = [...DEFAULT_SITES, ...OPTIONAL_SITES] as const;

export type SiteId = (typeof SITES)[number];
export type OptionalSiteId = (typeof OPTIONAL_SITES)[number];

export const OPTIONAL_ORIGINS: Readonly<Record<OptionalSiteId, readonly string[]>> = {
  copilot: ['https://copilot.com/*', 'https://copilot.cloud.microsoft/*'],
  perplexity: ['https://www.perplexity.ai/*'],
  deepseek: ['https://chat.deepseek.com/*'],
};

export const isOptionalSite = (site: SiteId): site is OptionalSiteId =>
  (OPTIONAL_SITES as readonly string[]).includes(site);
