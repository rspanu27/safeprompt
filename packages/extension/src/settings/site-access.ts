import { browser } from 'wxt/browser';
import { OPTIONAL_ORIGINS, isOptionalSite, type SiteId } from './sites';

/** Whether Chrome lets the extension run on a site, and how to ask. */
export interface SiteAccess {
  has(site: SiteId): Promise<boolean>;
  /** Shows Chrome's own prompt, so it has to be called from a click. */
  request(site: SiteId): Promise<boolean>;
}

export const chromeSiteAccess: SiteAccess = {
  has: (site) =>
    isOptionalSite(site)
      ? browser.permissions.contains({ origins: [...OPTIONAL_ORIGINS[site]] })
      : Promise.resolve(true),

  request: (site) =>
    isOptionalSite(site)
      ? browser.permissions.request({ origins: [...OPTIONAL_ORIGINS[site]] })
      : Promise.resolve(true),
};
