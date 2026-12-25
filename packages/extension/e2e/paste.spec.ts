import {
  REDACTED,
  SECRET,
  SITES,
  clickInside,
  closedText,
  dialog,
  dialogReady,
  editor,
  expect,
  notice,
  paste,
  seenByPage,
  test,
  text,
  type SiteName,
} from './fixtures';

const EDITORS = Object.keys(SITES) as SiteName[];

for (const site of EDITORS) {
  test.describe(site, () => {
    test('holds a secret, then puts in the redacted text', async ({ open }) => {
      const page = await open(site);
      await paste(page, SECRET);
      await dialogReady(page);
      expect(await text(page)).not.toContain('DATABASE_URL');

      await page.keyboard.press('Enter');
      await expect.poll(() => text(page)).toContain(REDACTED);
      await expect(dialog(page)).toHaveCount(0);
      expect(await text(page)).not.toContain('Hq7Kd0Lm2Pn9');
      expect((await seenByPage(page)).join()).not.toContain('Hq7Kd0Lm2Pn9');
    });

    test('puts in the original when told to', async ({ open }) => {
      const page = await open(site);
      await paste(page, SECRET);
      await clickInside(page, 'Paste original');
      await expect.poll(() => text(page)).toContain(SECRET);
    });

    test('leaves a clean paste alone', async ({ open }) => {
      const page = await open(site);
      await paste(page, 'why does my build take four minutes');
      await expect.poll(() => text(page)).toContain('four minutes');
      await expect(dialog(page)).toHaveCount(0);
    });

    test('puts in a long paste in one go, with every line in order', async ({ open }) => {
      const page = await open(site);
      const lines = Array.from({ length: 650 }, (_, i) => `line ${i}`);
      await paste(page, [SECRET, ...lines].join('\n'));
      await dialogReady(page);

      const inputs = async (): Promise<number> =>
        (await seenByPage(page)).filter((event) => event.startsWith('input:')).length;
      const before = await inputs();
      await page.keyboard.press('Enter');
      await expect.poll(() => text(page)).toContain('line 649');
      // One edit per line is what froze ChatGPT.
      expect((await inputs()) - before).toBeLessThan(3);

      const got = (await text(page)).split('\n').filter((line) => line.startsWith('line '));
      expect(got).toEqual(lines);
    });
  });
}

test('cancelling changes nothing and gives the editor back', async ({ open }) => {
  const page = await open('claude');
  await editor(page).click();
  await page.keyboard.type('draft ');
  await paste(page, SECRET);
  await dialogReady(page);

  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await page.keyboard.type('goes on');
  expect((await text(page)).trim()).toBe('draft goes on');
});

test('pastes at the caret, over the selection', async ({ open }) => {
  const page = await open('chatgpt');
  await editor(page).click();
  await page.keyboard.type('before after');
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowLeft');
  await page.evaluate((value) => navigator.clipboard.writeText(value), SECRET);
  await page.keyboard.press('ControlOrMeta+v');
  await dialogReady(page);
  await page.keyboard.press('Enter');

  await expect.poll(() => text(page)).toBe(`before ${REDACTED}after`);
});

test('leaves in what the user unticks', async ({ open }) => {
  const page = await open('signedOut');
  await paste(page, 'ask dana@acme.io about 10.0.4.17');
  await dialogReady(page);
  expect(await closedText(page)).toContain('10••••••17');

  // The first control after the primary button is the first value's checkbox.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await clickInside(page, 'Always allow');
  await expect.poll(() => closedText(page)).toContain('Always allowed');
  await clickInside(page, 'Paste redacted');
  await expect.poll(() => text(page)).toBe('ask [EMAIL_1] about 10.0.4.17');

  await page.reload();
  await paste(page, 'ping 10.0.4.17');
  await expect.poll(() => text(page)).toBe('ping 10.0.4.17');
  await expect(dialog(page)).toHaveCount(0);
});

test('keeps one meaning per placeholder over several pastes', async ({ open }) => {
  const page = await open('signedOut');
  for (const address of ['10.0.4.17', '10.0.4.18', '10.0.4.17']) {
    await paste(page, `${address} `);
    await dialogReady(page);
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);
  }
  await expect.poll(() => text(page)).toBe('[IP_1] [IP_2] [IP_1] ');
});

test('checks a message box it does not recognise, and says so', async ({ open }) => {
  const page = await open('chatgpt');
  await page.evaluate(() => {
    document.body.innerHTML = '<div contenteditable="true" style="height:80px"></div>';
  });
  await paste(page, 'nothing to see here');
  await expect(notice(page)).toHaveCount(1);
  expect(await closedText(page)).toContain('Your paste was still checked');
  expect(await text(page)).toContain('nothing to see here');

  await paste(page, SECRET);
  await dialogReady(page);
  await page.keyboard.press('Enter');
  await expect.poll(() => text(page)).toContain(REDACTED);
});

test('holds a link whose hidden address carries a token', async ({ open }) => {
  const page = await open('claude');
  const url = 'https://acme.io/d?access_token=Zk3Rw8Tn5Yb2Hc7J';
  await paste(page, 'see the dashboard', `<p>see <a href="${url}">the dashboard</a></p>`);
  await dialogReady(page);
  expect(await closedText(page)).toContain('sensitive addresses');

  await page.keyboard.press('Enter');
  await expect.poll(() => text(page)).toContain('see the dashboard');
  expect(await editor(page).innerHTML()).not.toContain('Zk3Rw8Tn5Yb2Hc7J');
});

test('checks text dropped in from outside the page', async ({ open }) => {
  const page = await open('claude');
  const box = await editor(page).boundingBox();
  if (box === null) throw new Error('no editor');

  const cdp = await page.context().newCDPSession(page);
  const at = { x: box.x + 20, y: box.y + 20 };
  const data = { items: [{ mimeType: 'text/plain', data: SECRET }], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'drop'] as const) {
    await cdp.send('Input.dispatchDragEvent', { type, ...at, data });
  }

  await dialogReady(page);
  expect(await text(page)).not.toContain('DATABASE_URL');
  await page.keyboard.press('Enter');
  await expect.poll(() => text(page)).toContain(REDACTED);
});

test('shows the page nothing of the dialog', async ({ open }) => {
  const page = await open('claude');
  await page.addStyleTag({
    content: '#safeprompt-host { display: none !important; opacity: 0 !important }',
  });
  await paste(page, SECRET);
  await dialogReady(page);
  expect(
    await page.evaluate(() => document.getElementById('safeprompt-host')?.shadowRoot),
  ).toBeNull();
  expect(await page.content()).not.toContain('DB_PASSWORD');

  // Nor can the page hide it.
  const style = await dialog(page).evaluate((host) => {
    const { display, opacity } = getComputedStyle(host);
    return { display, opacity };
  });
  expect(style).toEqual({ display: 'block', opacity: '1' });

  // The click is stopped at the dialog, so the page can't count it.
  const clicks = async (): Promise<number> =>
    (await seenByPage(page)).filter((event) => event.startsWith('click:')).length;
  const before = await clicks();
  await clickInside(page, 'Paste redacted');
  await expect(dialog(page)).toHaveCount(0);
  expect((await clicks()) - before).toBeLessThanOrEqual(1);
});

test('stores what kind of thing was found, and nothing that was pasted', async ({
  browserContext,
  open,
}) => {
  const page = await open('claude');
  await paste(page, `${SECRET} dana@acme.io`);
  await dialogReady(page);
  await page.keyboard.press('Enter');
  await expect(dialog(page)).toHaveCount(0);

  const stored = (): Promise<string> | undefined =>
    browserContext
      .serviceWorkers()[0]
      ?.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));

  await expect.poll(stored).toContain('database-url');
  for (const value of ['Hq7Kd0Lm2Pn9', 'svc', 'db-prod-01', 'orders', 'dana']) {
    expect(await stored()).not.toContain(value);
  }
});
