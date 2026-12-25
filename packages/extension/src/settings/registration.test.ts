import { describe, expect, it, vi } from 'vitest';
import { syncOptionalSites, type RegistrationApi } from './registration';

function api(granted: string[], registered: boolean) {
  const calls = {
    register: vi.fn(() => Promise.resolve()),
    update: vi.fn(() => Promise.resolve()),
    unregister: vi.fn(() => Promise.resolve()),
  };
  const full: RegistrationApi = {
    grantedOrigins: () => Promise.resolve(granted),
    registered: () => Promise.resolve(registered),
    ...calls,
  };
  return { full, calls };
}

const PERPLEXITY = 'https://www.perplexity.ai/*';

describe('syncOptionalSites', () => {
  it('registers only optional sites, however wide the access is', async () => {
    const { full, calls } = api([PERPLEXITY, 'https://claude.ai/*', '<all_urls>'], false);
    await syncOptionalSites(full);
    expect(calls.register).toHaveBeenCalledWith('optional-sites', [PERPLEXITY]);
  });

  it('updates an existing registration and does not add a second', async () => {
    const { full, calls } = api([PERPLEXITY], true);
    await syncOptionalSites(full);
    expect(calls.update).toHaveBeenCalledWith('optional-sites', [PERPLEXITY]);
    expect(calls.register).not.toHaveBeenCalled();
  });

  it('removes it once access is taken away, and does nothing without any', async () => {
    const before = api(['https://claude.ai/*'], true);
    await syncOptionalSites(before.full);
    expect(before.calls.unregister).toHaveBeenCalledWith('optional-sites');

    const never = api([], false);
    await syncOptionalSites(never.full);
    for (const call of Object.values(never.calls)) expect(call).not.toHaveBeenCalled();
  });
});
