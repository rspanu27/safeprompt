import type { Page } from '@playwright/test';
import { SECRET, clickInside, dialog, dialogReady, expect, notice, paste, test } from './fixtures';

const REPLY = 'psql -h [DB_HOST_1] -U [DB_USER_1] [DB_NAME_1]';
const RESTORED = 'psql -h db-prod-01.internal -U svc orders';

async function chat(page: Page): Promise<void> {
  await paste(page, SECRET);
  await dialogReady(page);
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);

  await page.evaluate((reply) => {
    const chatBox = document.getElementById('chat');
    if (chatBox === null) return;
    chatBox.innerHTML = `<article><div><span>bash</span>
      <button id="copy" aria-label="Copy code">Copy</button></div>
      <pre><code id="code">${reply}</code></pre></article>`;
    document.getElementById('copy')?.addEventListener('click', () => {
      void navigator.clipboard.writeText(reply);
    });
  }, REPLY);
}

const clipboard = (page: Page): Promise<string> =>
  page.evaluate(() => navigator.clipboard.readText());

test('fills in the real values after copying a selection', async ({ open }) => {
  const page = await open('claude');
  await chat(page);

  await page.locator('#code').selectText();
  await page.keyboard.press('ControlOrMeta+c');
  await expect(notice(page)).toHaveCount(1);
  expect(await clipboard(page)).toBe(REPLY);

  await clickInside(page, 'Copy with real values');
  await expect.poll(() => clipboard(page)).toBe(RESTORED);
});

test("fills them in after using the page's own copy button", async ({ open }) => {
  const page = await open('claude');
  await chat(page);

  await page.locator('#copy').click();
  await clickInside(page, 'Copy with real values');
  await expect.poll(() => clipboard(page)).toBe(RESTORED);
});

test('forgets the values when the page is reloaded', async ({ open }) => {
  const page = await open('claude');
  await chat(page);
  await page.reload();
  await page.evaluate((reply) => {
    document.getElementById('chat')?.append(reply);
  }, REPLY);

  await page.locator('#chat').selectText();
  await page.keyboard.press('ControlOrMeta+c');
  await expect(notice(page)).toHaveCount(0);

  // The old placeholders are still in the conversation, so new values must not
  // be given the same ones.
  await paste(page, 'postgres://app:Rt4Yu8Iop2@other.internal/billing');
  await dialogReady(page);
  await page.keyboard.press('Enter');
  await expect(page.locator('.ProseMirror')).toContainText('@[DB_HOST_2]/[DB_NAME_2]');
});
