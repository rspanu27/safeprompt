import { afterEach, describe, expect, it, vi } from 'vitest';
import { RELEASE } from '../../whats-new/release';
import { click, mount, type Mounted } from '../testing';
import { WhatsNewNotice } from './WhatsNewNotice';

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

describe('WhatsNewNotice', () => {
  it('lists every change, without taking focus', async () => {
    const before = document.activeElement;
    mounted = await mount(<WhatsNewNotice onDismiss={() => undefined} />);

    const items = [...mounted.container.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual([...RELEASE.changes]);
    expect(mounted.container.querySelector('.notice')?.getAttribute('role')).toBe('status');
    expect(document.activeElement).toBe(before);
  });

  it('can be dismissed', async () => {
    const onDismiss = vi.fn();
    mounted = await mount(<WhatsNewNotice onDismiss={onDismiss} />);
    click(mounted.container.querySelector('button'));
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});
