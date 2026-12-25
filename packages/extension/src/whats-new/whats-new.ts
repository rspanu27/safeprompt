import type { StorageArea } from '../storage/area';
import { RELEASE } from './release';

/** Holds the version whose changes the user hasn't been shown yet. */
const KEY = 'whatsNew';

function isNewer(a: string, b: string): boolean {
  const [left, right] = [a, b].map((version) => version.split('.').map(Number));
  for (let i = 0; i < 4; i++) {
    const difference = (left?.[i] ?? 0) - (right?.[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return false;
}

/** Called after an update. A new install has nothing to compare against, so it isn't one. */
export async function noteUpdate(
  area: StorageArea,
  previous: string,
  current: string,
  release: string = RELEASE.version,
): Promise<void> {
  if (isNewer(release, previous) && !isNewer(release, current)) await area.set(KEY, release);
}

export interface WhatsNewOptions {
  readonly area: StorageArea;
  /** Resolves once the page can take a notice. */
  readonly ready: Promise<unknown>;
  readonly enabled: () => boolean;
  /** Put the notice up. Returns a way to take it down again. */
  readonly show: (onDismiss: () => void) => () => void;
}

/**
 * Show the notice if there is one to show, until the user dismisses it.
 * Dismissing it in one tab takes it down in the others.
 */
export async function installWhatsNew(options: WhatsNewOptions): Promise<void> {
  const { area, ready, enabled, show } = options;
  let close: (() => void) | undefined;

  const update = (pending: unknown): void => {
    if (pending !== RELEASE.version) {
      close?.();
      close = undefined;
    } else if (close === undefined && enabled()) {
      close = show(() => {
        area.remove(KEY).catch(() => undefined);
      });
    }
  };

  await ready;
  // Also covers a page that was restored before the update was recorded.
  area.onChanged(KEY, update);
  update(await area.get(KEY));
}

/** Time for the site to finish drawing. Some replace the whole page as they start. */
const SETTLE_MS = 1500;

/** Resolves when the page has loaded and the user is looking at it. */
export async function pageInView(doc: Document = document): Promise<void> {
  if (doc.readyState !== 'complete') {
    await new Promise((resolve) => {
      window.addEventListener('load', resolve, { once: true });
    });
  }
  await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

  if (doc.visibilityState === 'visible') return;
  await new Promise<void>((resolve) => {
    const check = (): void => {
      if (doc.visibilityState !== 'visible') return;
      doc.removeEventListener('visibilitychange', check);
      resolve();
    };
    doc.addEventListener('visibilitychange', check);
  });
}
