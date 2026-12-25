import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, test as base, type BrowserContext, type Page } from '@playwright/test';
import { build } from 'esbuild';

export const BUILT = fileURLToPath(new URL('../.output/chrome-mv3', import.meta.url));

export const SECRET = 'DATABASE_URL=postgres://svc:Hq7Kd0Lm2Pn9@db-prod-01.internal:5432/orders';
export const REDACTED =
  'DATABASE_URL=postgres://[DB_USER_1]:[DB_PASSWORD_1]@[DB_HOST_1]:5432/[DB_NAME_1]';

export const SITES = {
  chatgpt: { url: 'https://chatgpt.com/', page: 'prosemirror.ts' },
  signedOut: { url: 'https://chatgpt.com/signed-out', page: 'react.tsx' },
  claude: { url: 'https://claude.ai/new', page: 'prosemirror.ts' },
  gemini: { url: 'https://gemini.google.com/app', page: 'quill-legacy.ts' },
  geminiNew: { url: 'https://gemini.google.com/app/new', page: 'quill.ts' },
  perplexity: { url: 'https://www.perplexity.ai/', page: 'lexical.ts' },
} as const;

export type SiteName = keyof typeof SITES;

const bundles = new Map<string, Promise<string>>();

function bundle(page: string): Promise<string> {
  let script = bundles.get(page);
  if (script === undefined) {
    script = build({
      entryPoints: [fileURLToPath(new URL(`pages/${page}`, import.meta.url))],
      bundle: true,
      write: false,
      format: 'iife',
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"production"' },
    }).then((result) => result.outputFiles[0]?.text ?? '');
    bundles.set(page, script);
  }
  return script;
}

const html = (script: string): string => `<!doctype html>
<meta charset="utf-8">
<style>
  .ProseMirror, .ql-editor, [contenteditable] { min-height: 80px; white-space: pre-wrap; border: 1px solid; }
  .ql-clipboard { position: absolute; left: -10000px; height: 1px; overflow: hidden; }
</style>
<div id="editor"></div>
<div id="chat"></div>
<script>
  // What the page itself can observe, so tests can check what never reaches it.
  window.seen = [];
  for (const type of ['paste', 'drop', 'change', 'click', 'input']) {
    document.addEventListener(type, (event) => {
      const data = event.clipboardData ?? event.dataTransfer;
      window.seen.push(type + ':' + (data?.getData('text/plain') ?? ''));
    }, true);
  }
</script>
<script>${script.replaceAll('</script', '<\\/script')}</script>`;

/**
 * The built extension, with the optional sites allowed from the start. Chrome's
 * permission prompt can't be answered from a test.
 */
async function extensionWithAllSites(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'safeprompt-e2e-'));
  await cp(BUILT, dir, { recursive: true });

  const path = join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(path, 'utf8')) as {
    host_permissions: string[];
    optional_host_permissions: string[];
  };
  manifest.host_permissions.push(...manifest.optional_host_permissions);
  manifest.optional_host_permissions = [];
  await writeFile(path, JSON.stringify(manifest));
  return dir;
}

interface Fixtures {
  /** Requests that were not answered by a test page. There should never be any. */
  strayRequests: string[];
  open: (site: SiteName) => Promise<Page>;
}

interface WorkerFixtures {
  browserContext: BrowserContext;
}

/**
 * Real Chromium with the real extension, on the real addresses. The pages are
 * answered from here, so nothing is sent to the sites, but the editors in them
 * are the same libraries the sites use.
 */
export const test = base.extend<Fixtures, WorkerFixtures>({
  browserContext: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const extension = await extensionWithAllSites();
      const context = await chromium.launchPersistentContext('', {
        channel: 'chromium',
        headless: true,
        viewport: { width: 1000, height: 800 },
        permissions: ['clipboard-read', 'clipboard-write'],
        args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
      });

      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
      await expect
        .poll(() =>
          worker.evaluate(
            async () => (await chrome.scripting.getRegisteredContentScripts()).length,
          ),
        )
        .toBe(1);

      await use(context);
      await context.close();
      await rm(extension, { recursive: true, force: true });
    },
    { scope: 'worker' },
  ],

  strayRequests: async ({ browserContext }, use) => {
    const stray: string[] = [];
    await browserContext.route(/^https?:/, async (route) => {
      const url = route.request().url();
      const site = Object.values(SITES).find((s) => s.url === url);
      if (site === undefined) {
        if (!url.endsWith('/favicon.ico')) stray.push(url);
        await route.fulfill({ status: 404, body: '' });
        return;
      }
      await route.fulfill({ contentType: 'text/html', body: html(await bundle(site.page)) });
    });

    await use(stray);
    await browserContext.unrouteAll();
    expect(stray).toEqual([]);
  },

  open: async ({ browserContext, strayRequests: _routed }, use) => {
    const worker = browserContext.serviceWorkers()[0];
    await worker?.evaluate(() => chrome.storage.local.clear());

    const pages: Page[] = [];
    await use(async (site) => {
      const page = await browserContext.newPage();
      pages.push(page);
      await page.goto(SITES[site].url);
      await editor(page).waitFor();
      return page;
    });
    for (const page of pages) await page.close();
  },
});

export { expect };

export const editor = (page: Page) =>
  page.locator('textarea, [contenteditable="true"]:not(.ql-clipboard)').first();

/** A real Ctrl+V, from a clipboard filled the way a copy would fill it. */
export async function paste(page: Page, text: string, html?: string): Promise<void> {
  await page.evaluate(
    async ([plain, rich]) => {
      const types: Record<string, Blob> = {
        'text/plain': new Blob([plain ?? ''], { type: 'text/plain' }),
      };
      if (rich !== undefined) types['text/html'] = new Blob([rich], { type: 'text/html' });
      await navigator.clipboard.write([new ClipboardItem(types)]);
    },
    [text, html] as const,
  );
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('ControlOrMeta+v');
}

export const dialog = (page: Page) => page.locator('#safeprompt-host');
export const notice = (page: Page) => page.locator('#safeprompt-notice');

/** The dialog takes focus once it has drawn, and keys go to the page until then. */
export async function dialogReady(page: Page): Promise<void> {
  await expect.poll(() => page.evaluate(() => document.activeElement?.id)).toBe('safeprompt-host');
}

export const text = (page: Page): Promise<string> =>
  editor(page).evaluate((el) =>
    el instanceof HTMLTextAreaElement ? el.value : (el as HTMLElement).innerText,
  );

interface ClosedNode {
  readonly nodeId: number;
  readonly nodeName: string;
  readonly nodeValue: string;
  readonly children?: ClosedNode[];
  readonly shadowRoots?: ClosedNode[];
}

const childrenOf = (node: ClosedNode): ClosedNode[] => [
  ...(node.children ?? []),
  ...(node.shadowRoots ?? []),
];
const textOf = (node: ClosedNode): string =>
  node.nodeName === 'STYLE' ? '' : node.nodeValue + childrenOf(node).map(textOf).join('');

/**
 * The dialog's shadow root is closed, to the page and to Playwright's locators.
 * The debugger can still look inside.
 */
async function insideClosed(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const { root } = (await cdp.send('DOM.getDocument', { depth: -1, pierce: true })) as {
    root: ClosedNode;
  };

  const hosts: ClosedNode[] = [];
  const buttons: ClosedNode[] = [];
  const walk = (node: ClosedNode, inside: boolean): void => {
    const within = inside || (node.shadowRoots ?? []).length > 0;
    if (!inside && within) hosts.push(node);
    if (within && node.nodeName === 'BUTTON') buttons.push(node);
    for (const child of childrenOf(node)) walk(child, within);
  };
  walk(root, false);
  return { cdp, hosts, buttons };
}

export async function closedText(page: Page): Promise<string> {
  const { cdp, hosts } = await insideClosed(page);
  await cdp.detach();
  return hosts.map(textOf).join('\n');
}

/** Click a button inside the dialog or a notice, with the real mouse. */
export async function clickInside(page: Page, name: string): Promise<void> {
  await expect.poll(() => closedText(page)).toContain(name);
  const { cdp, buttons } = await insideClosed(page);
  const button = buttons.find((b) => textOf(b) === name);
  if (button === undefined) throw new Error(`no button "${name}"`);

  await cdp.send('DOM.scrollIntoViewIfNeeded', { nodeId: button.nodeId });
  const { model } = await cdp.send('DOM.getBoxModel', { nodeId: button.nodeId });
  await cdp.detach();
  const [x1 = 0, y1 = 0, , , x2 = 0, y2 = 0] = model.content;
  await page.mouse.click((x1 + x2) / 2, (y1 + y2) / 2);
}

export const seenByPage = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { seen: string[] }).seen);
