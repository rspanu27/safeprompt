import { scanText, severityAtLeast, type ScanOptions, type ScanResult } from '@safeprompt/core';
import type { PastePolicy } from '../settings/policy';

/** Larger files are left alone: scanning one would hold the page up. */
export const MAX_FILE_BYTES = 1024 * 1024;

const TEXT_TYPE =
  /^(?:text\/|application\/(?:json|xml|x-?yaml|yaml|toml|sql|x-sh|javascript|typescript|x-httpd-php|x-pem-file|x-ndjson))/;

/** Browsers give many of these no type, or a wrong one: `.ts` is a video format. */
const TEXT_NAME =
  /(?:^|[\\/])(?:\.env[\w.-]*|\.?(?:npmrc|netrc|pgpass|gitconfig|bashrc|zshrc|htpasswd)|dockerfile|makefile|credentials|config|id_(?:rsa|dsa|ecdsa|ed25519))$|\.(?:txt|md|log|csv|tsv|env|ini|cfg|conf|config|properties|toml|ya?ml|json[lc5]?|xml|html?|css|sql|sh|bash|zsh|ps1|bat|cmd|py|rb|php|java|kt|kts|scala|go|rs|c|h|cc|cpp|hpp|cs|swift|dart|lua|pl|r|js|jsx|mjs|cjs|ts|tsx|vue|svelte|tf|tfvars|hcl|gradle|pem|key|crt|asc|ppk|ovpn|ipynb|diff|patch|eml)$/i;

export function isTextFile(file: File): boolean {
  return TEXT_TYPE.test(file.type) || TEXT_NAME.test(file.name);
}

const shouldCheck = (file: File): boolean =>
  file.size > 0 && file.size <= MAX_FILE_BYTES && isTextFile(file);

export interface FileDecision {
  readonly name: string;
  readonly original: string;
  readonly result: ScanResult;
  readonly site: string;
}

/** The text to attach instead, or null to leave the file out. */
export type FileChoice = string | null;

export interface AttachmentOptions {
  readonly site: string;
  readonly policy: () => PastePolicy & { readonly files: boolean };
  readonly tokens: Pick<ScanOptions, 'known' | 'reserved'>;
  /** Ask about one file. Files are asked about one at a time. */
  readonly onHold: (decision: FileDecision) => Promise<FileChoice>;
}

/** Events this module sends on to the page, which must not be held again. */
const released = new WeakSet<Event>();

/** Ask about each file that needs it, and return the ones to attach. */
export async function reviewFiles(
  files: readonly File[],
  options: AttachmentOptions,
): Promise<File[]> {
  const kept: File[] = [];

  for (const file of files) {
    if (!shouldCheck(file)) {
      kept.push(file);
      continue;
    }

    const original = await file.text();
    const { scan, threshold } = options.policy();
    // A NUL means it isn't text after all, whatever it is called.
    const result = original.includes('\0')
      ? null
      : scanText(original, { ...scan, ...options.tokens });

    if (
      result === null ||
      result.findings.length === 0 ||
      !severityAtLeast(result.risk.level, threshold)
    ) {
      kept.push(file);
      continue;
    }

    const choice = await options.onHold({ name: file.name, original, result, site: options.site });
    if (choice === null) continue;
    kept.push(
      choice === original
        ? file
        : new File([choice], file.name, { type: file.type, lastModified: file.lastModified }),
    );
  }

  return kept;
}

function transferOf(files: readonly File[]): DataTransfer {
  const transfer = new DataTransfer();
  for (const file of files) transfer.items.add(file);
  return transfer;
}

function release(target: EventTarget, event: Event): void {
  released.add(event);
  target.dispatchEvent(event);
}

/** A dropped folder is only reachable through the original event. */
function hasFolder(transfer: DataTransfer): boolean {
  return [...transfer.items].some((item) => item.webkitGetAsEntry()?.isDirectory === true);
}

/**
 * Check text files on their way into the page.
 *
 * Reading a file takes a moment, so the event that delivers it is stopped,
 * the file is read, and an equivalent event is sent once there is an answer.
 * Anything without a text file in it is not touched at all.
 */
export function installAttachmentCheck(options: AttachmentOptions): () => void {
  const active = (files: readonly File[]): boolean => {
    const policy = options.policy();
    return policy.active && policy.files && files.some(shouldCheck);
  };

  /** Whatever goes wrong, the user's files still arrive. */
  const review = (files: File[], deliver: (kept: File[]) => void): void => {
    reviewFiles(files, options).then(deliver, () => {
      deliver(files);
    });
  };

  const onPick = (event: Event): void => {
    const input = event.composedPath()[0];
    if (released.has(event) || !(input instanceof HTMLInputElement) || input.type !== 'file') {
      return;
    }

    const files = [...(input.files ?? [])];
    if (!active(files)) return;

    event.stopImmediatePropagation();
    // The browser sends `input` and then `change` for the same choice.
    if (event.type === 'input') return;

    review(files, (kept) => {
      if (kept.length === 0) {
        input.value = '';
        return;
      }
      if (kept.some((file, i) => file !== files[i]) || kept.length !== files.length) {
        input.files = transferOf(kept).files;
      }
      release(input, new Event('input', { bubbles: true, composed: true }));
      release(input, new Event('change', { bubbles: true }));
    });
  };

  const onTransfer = (event: Event): void => {
    if (released.has(event)) return;

    const transfer =
      event instanceof DragEvent ? event.dataTransfer : (event as ClipboardEvent).clipboardData;
    const files = [...(transfer?.files ?? [])];
    if (transfer === null || !active(files) || hasFolder(transfer)) return;

    const target = event.composedPath()[0] ?? document.body;
    event.preventDefault();
    event.stopImmediatePropagation();

    review(files, (kept) => {
      const shared = { bubbles: true, cancelable: true, composed: true };
      const data = transferOf(kept);

      if (!(event instanceof DragEvent)) {
        if (kept.length > 0) {
          release(target, new ClipboardEvent('paste', { ...shared, clipboardData: data }));
        }
        return;
      }

      // Pages show a "drop files here" cover while something is dragged over
      // them. If nothing is left to drop, leaving is what takes it away.
      const { clientX, clientY, screenX, screenY } = event;
      release(
        target,
        new DragEvent(kept.length > 0 ? 'drop' : 'dragleave', {
          ...shared,
          clientX,
          clientY,
          screenX,
          screenY,
          dataTransfer: data,
        }),
      );
    });
  };

  const guarded =
    (listener: (event: Event) => void) =>
    (event: Event): void => {
      try {
        listener(event);
      } catch {
        // The event carries on to the page as if nothing was listening.
      }
    };

  const listeners: readonly (readonly [string, (event: Event) => void])[] = [
    ['input', guarded(onPick)],
    ['change', guarded(onPick)],
    ['drop', guarded(onTransfer)],
    ['paste', guarded(onTransfer)],
  ];

  for (const [type, listener] of listeners) window.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of listeners) window.removeEventListener(type, listener, true);
  };
}
