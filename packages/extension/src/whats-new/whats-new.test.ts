import { act } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { showWhatsNew } from '../content/show';
import { memoryArea, type StorageArea } from '../storage/area';
import { settle } from '../ui/testing';
import { RELEASE } from './release';
import { installWhatsNew, noteUpdate } from './whats-new';

const pending = (area: StorageArea): Promise<unknown> => area.get('whatsNew');

describe('noteUpdate', () => {
  it.each([
    ['1.0.3', '1.1.0', true],
    ['1.0.10', '1.1.0', true],
    // Skipped the release itself.
    ['1.0.3', '1.1.1', true],
    ['0.2.0', '2.0.0', true],
    // Already had it.
    ['1.1.0', '1.1.1', false],
    ['1.10.0', '1.10.1', false],
    // An unpacked extension reloaded in place.
    ['1.1.0', '1.1.0', false],
    // The notes are written, but the version hasn't been raised yet.
    ['1.0.2', '1.0.3', false],
  ])('from %s to %s: %s', async (previous, current, expected) => {
    const area = memoryArea();
    await noteUpdate(area, previous, current, '1.1.0');
    expect(await pending(area)).toBe(expected ? '1.1.0' : undefined);
  });

  it('keeps a notice nobody has seen when a small fix follows', async () => {
    const area = memoryArea();
    await noteUpdate(area, '1.0.3', '1.1.0', '1.1.0');
    await noteUpdate(area, '1.1.0', '1.1.1', '1.1.0');
    expect(await pending(area)).toBe('1.1.0');
  });
});

describe('installWhatsNew', () => {
  const close = vi.fn();
  const show = vi.fn((_onDismiss: () => void) => close);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  const install = (area: StorageArea, enabled = true): Promise<void> =>
    installWhatsNew({ area, ready: Promise.resolve(), enabled: () => enabled, show });

  it('shows nothing unless there was an update', async () => {
    await install(memoryArea());
    await install(memoryArea({ whatsNew: '0.9.0' }));
    await install(memoryArea({ whatsNew: { odd: true } }));
    expect(show).not.toHaveBeenCalled();
  });

  it('stays quiet where SafePrompt is turned off', async () => {
    const area = memoryArea({ whatsNew: RELEASE.version });
    await install(area, false);
    expect(show).not.toHaveBeenCalled();
    expect(await pending(area)).toBe(RELEASE.version);
  });

  it('comes back until dismissed, then never again', async () => {
    const area = memoryArea({ whatsNew: RELEASE.version });
    await install(area);
    await install(area);
    expect(show).toHaveBeenCalledTimes(2);

    show.mock.calls[0]?.[0]();
    await settle();
    // Both tabs.
    expect(close).toHaveBeenCalledTimes(2);

    await install(area);
    expect(show).toHaveBeenCalledTimes(2);
  });

  it('shows up on a page that was open before the update was recorded', async () => {
    const area = memoryArea();
    await install(area);
    await area.set('whatsNew', RELEASE.version);
    expect(show).toHaveBeenCalledOnce();
  });

  it('waits for the page', async () => {
    const area = memoryArea({ whatsNew: RELEASE.version });
    void installWhatsNew({ area, ready: new Promise(() => undefined), enabled: () => true, show });
    await settle();
    expect(show).not.toHaveBeenCalled();
  });
});

describe('showWhatsNew', () => {
  it('does not time out like the other notices', async () => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    let close: () => void = () => undefined;
    act(() => {
      close = showWhatsNew(() => undefined);
    });
    act(() => {
      vi.advanceTimersByTime(10 * 60 * 1000);
    });
    vi.useRealTimers();

    expect(document.getElementById('safeprompt-notice')).not.toBeNull();
    act(close);
    await settle();
    expect(document.getElementById('safeprompt-notice')).toBeNull();
  });
});
