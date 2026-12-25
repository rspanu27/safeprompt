import { afterEach, describe, expect, it, vi } from 'vitest';
import { click, mount, settle, type Mounted } from '../testing';
import { RestoreNotice } from './RestoreNotice';

let mounted: Mounted | undefined;

afterEach(() => {
  mounted?.unmount();
  mounted = undefined;
});

async function show(onRestore: () => Promise<void>, count = 2): Promise<HTMLElement> {
  mounted = await mount(
    <RestoreNotice count={count} onRestore={onRestore} onDismiss={() => undefined} />,
  );
  return mounted.container;
}

const button = (container: HTMLElement, name: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === name);

describe('RestoreNotice', () => {
  it('changes the clipboard only when asked, and says when it has', async () => {
    const restore = vi.fn(() => Promise.resolve());
    const container = await show(restore);
    expect(container.textContent).toContain('2 values');
    expect(restore).not.toHaveBeenCalled();

    click(button(container, 'Copy with real values'));
    await settle();

    expect(restore).toHaveBeenCalledOnce();
    expect(container.textContent).toContain('Copied with your real values');
    expect(button(container, 'Copy with real values')).toBeUndefined();
  });

  it('says so when the clipboard refuses', async () => {
    const container = await show(() => Promise.reject(new Error('denied')), 1);
    expect(container.textContent).toContain('one value');

    click(button(container, 'Copy with real values'));
    await settle();
    expect(container.textContent).toContain('nothing was changed');
  });
});
