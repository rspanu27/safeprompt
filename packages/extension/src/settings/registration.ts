import { OPTIONAL_ORIGINS } from './sites';

const SCRIPT_ID = 'optional-sites';

/** The parts of `chrome.scripting` and `chrome.permissions` this needs. */
export interface RegistrationApi {
  readonly grantedOrigins: () => Promise<readonly string[]>;
  readonly registered: (id: string) => Promise<boolean>;
  readonly register: (id: string, matches: string[]) => Promise<void>;
  readonly update: (id: string, matches: string[]) => Promise<void>;
  readonly unregister: (id: string) => Promise<void>;
}

/** Run the content script on exactly the optional sites the user has allowed. */
export async function syncOptionalSites(api: RegistrationApi): Promise<void> {
  const granted = new Set(await api.grantedOrigins());
  const matches = Object.values(OPTIONAL_ORIGINS)
    .flat()
    .filter((origin) => granted.has(origin));
  const registered = await api.registered(SCRIPT_ID);

  if (matches.length === 0) {
    if (registered) await api.unregister(SCRIPT_ID);
  } else if (registered) {
    await api.update(SCRIPT_ID, matches);
  } else {
    await api.register(SCRIPT_ID, matches);
  }
}
