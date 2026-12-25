import { writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import {
  REDACTED,
  SECRET,
  clickInside,
  closedText,
  dialog,
  dialogReady,
  expect,
  test,
} from './fixtures';

const received = (page: Page) => page.locator('#files');
const env = { name: 'prod.env', mimeType: '', buffer: Buffer.from(SECRET) };
const png = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(SECRET) };
const clean = { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('all fine') };

test('attaches a redacted copy of a file with secrets in it', async ({ open }) => {
  const page = await open('signedOut');
  await page.locator('#picker').setInputFiles(env);
  await dialogReady(page);
  expect(await closedText(page)).toContain('prod.env');
  await expect(received(page)).toHaveText('[]');

  await page.keyboard.press('Enter');
  await expect(received(page)).toHaveText(JSON.stringify([`prod.env=${REDACTED}`]));
});

test('attaches the original when told to, and nothing when cancelled', async ({ open }) => {
  const page = await open('signedOut');
  await page.locator('#picker').setInputFiles(env);
  await clickInside(page, 'Attach original');
  await expect(received(page)).toHaveText(JSON.stringify([`prod.env=${SECRET}`]));

  await page.locator('#picker').setInputFiles([]);
  await page.locator('#picker').setInputFiles(env);
  await dialogReady(page);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(received(page)).toHaveText(JSON.stringify([`prod.env=${SECRET}`]));
});

test('leaves clean files and images alone', async ({ open }) => {
  const page = await open('signedOut');
  await page.locator('#picker').setInputFiles([clean, png]);
  await expect(received(page)).toHaveText(
    JSON.stringify(['notes.txt=all fine', `photo.png=${SECRET}`]),
  );
  await expect(dialog(page)).toHaveCount(0);
});

test('checks a dropped file', async ({ open }, info) => {
  const path = info.outputPath('prod.env');
  await writeFile(path, SECRET);

  const page = await open('signedOut');
  const box = await page.locator('#dropzone').boundingBox();
  if (box === null) throw new Error('no dropzone');

  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: [path], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await cdp.send('Input.dispatchDragEvent', { type, x: box.x + 10, y: box.y + 10, data });
  }

  await dialogReady(page);
  await expect(received(page)).toHaveText('[]');
  await page.keyboard.press('Enter');
  await expect(received(page)).toHaveText(JSON.stringify([`prod.env=${REDACTED}`]));
});

test('checks a pasted file', async ({ open }) => {
  const page = await open('signedOut');
  await page.evaluate((content) => {
    window.addEventListener('paste', (event) => {
      const [file] = event.clipboardData?.files ?? [];
      void file?.text().then((t) => (document.title = t));
    });
    const data = new DataTransfer();
    data.items.add(new File([content], 'prod.env'));
    document
      .querySelector('textarea')
      ?.dispatchEvent(
        new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
      );
  }, SECRET);

  await dialogReady(page);
  await page.keyboard.press('Enter');
  await expect(page).toHaveTitle(REDACTED);
});
