import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { RELEASE } from '../src/whats-new/release';
import { BUILT, clickInside, closedText, expect, notice, test } from './fixtures';

const CHATGPT = 'https://chatgpt.com/';
/** Longer than the notice waits for a page to settle. */
const LONG_ENOUGH = 3000;

async function setVersion(extension: string, version: string): Promise<void> {
  const path = join(extension, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8')) as { version: string };
  manifest.version = version;
  await writeFile(path, JSON.stringify(manifest));
}

async function openChat(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto(CHATGPT);
  return page;
}

test('says what is new after an update, until it is dismissed', async () => {
  const extension = await mkdtemp(join(tmpdir(), 'safeprompt-update-'));
  await cp(BUILT, extension, { recursive: true });
  await setVersion(extension, '1.0.3');

  // Loaded over the debugger rather than from the command line, because loading
  // the same folder again is then a real update to Chrome.
  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    ignoreDefaultArgs: ['--disable-extensions'],
    args: ['--enable-unsafe-extension-debugging'],
  });
  try {
    await context.route(/^https?:/, (route) =>
      route.fulfill({ contentType: 'text/html', body: '<textarea></textarea>' }),
    );
    const browser = await context.browser()?.newBrowserCDPSession();
    if (browser === undefined) throw new Error('no connection to the browser');
    await browser.send('Extensions.loadUnpacked', { path: extension });

    // A new install has nothing to announce.
    const before = await openChat(context);
    await before.waitForTimeout(LONG_ENOUGH);
    await expect(notice(before)).toHaveCount(0);

    await setVersion(extension, RELEASE.version);
    await browser.send('Extensions.loadUnpacked', { path: extension });

    const first = await openChat(context);
    await expect(notice(first)).toHaveCount(1);
    expect(await closedText(first)).toContain(RELEASE.changes[0]);
    const second = await openChat(context);
    await expect(notice(second)).toHaveCount(1);

    await first.bringToFront();
    await clickInside(first, 'Got it');
    await expect(notice(first)).toHaveCount(0);
    await expect(notice(second)).toHaveCount(0);

    await first.reload();
    await first.waitForTimeout(LONG_ENOUGH);
    await expect(notice(first)).toHaveCount(0);
  } finally {
    await context.close();
    await rm(extension, { recursive: true, force: true });
  }
});
