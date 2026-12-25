import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';
import { syncOptionalSites, type RegistrationApi } from '../settings/registration';
import { localArea } from '../storage/browser';
import { noteUpdate } from '../whats-new/whats-new';

/** Built from `content.ts`. Named here because these registrations are made at run time. */
const CONTENT_SCRIPT = '/content-scripts/content.js' as const;

const api: RegistrationApi = {
  grantedOrigins: async () => (await browser.permissions.getAll()).origins ?? [],
  registered: async (id) =>
    (await browser.scripting.getRegisteredContentScripts({ ids: [id] })).length > 0,
  register: (id, matches) =>
    browser.scripting.registerContentScripts([
      { id, matches, js: [CONTENT_SCRIPT], runAt: 'document_start' },
    ]),
  update: (id, matches) =>
    browser.scripting.updateContentScripts([{ id, matches, js: [CONTENT_SCRIPT] }]),
  unregister: (id) => browser.scripting.unregisterContentScripts({ ids: [id] }),
};

export default defineBackground(() => {
  // One at a time: two of these overlapping could both try to register.
  let queue = Promise.resolve();
  const sync = (): void => {
    queue = queue.then(() => syncOptionalSites(api)).catch(() => undefined);
  };

  // Chrome drops the registrations when the extension is updated.
  browser.runtime.onInstalled.addListener(sync);
  browser.runtime.onInstalled.addListener(({ reason, previousVersion }) => {
    if (reason !== 'update' || previousVersion === undefined) return;
    const { version } = browser.runtime.getManifest();
    noteUpdate(localArea, previousVersion, version).catch(() => undefined);
  });
  browser.runtime.onStartup.addListener(sync);
  browser.permissions.onAdded.addListener(sync);
  browser.permissions.onRemoved.addListener(sync);
});
