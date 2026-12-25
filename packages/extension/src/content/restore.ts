import { failOpen } from './guard';
import type { PlaceholderSession } from './session';

export interface RestoreOptions {
  readonly session: PlaceholderSession;
  readonly enabled: () => boolean;
  /** Called with the text that was copied, when placeholders in it can be filled in. */
  readonly onOffer: (copied: string, count: number) => void;
}

const COPY_BUTTON = /\bcop(?:y|ied)\b/i;

/** Enough text for a parent to be a message, not a toolbar. */
const MESSAGE_LENGTH = 40;

function copiedSelection(event: Event): string {
  const field = event.composedPath()[0];
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) {
    return field.value.slice(field.selectionStart ?? 0, field.selectionEnd ?? 0);
  }
  return window.getSelection()?.toString() ?? '';
}

function textWithoutButtons(element: Element): string {
  let text = element.textContent;
  for (const button of element.querySelectorAll('button, [role="button"]')) {
    text = text.replace(button.textContent, '');
  }
  return text.trim();
}

/**
 * The text a "Copy" button is about to copy.
 *
 * The button writes to the clipboard from the page's own code, which can't be
 * seen from here, and reading the clipboard back would need a permission. So
 * this finds what the button belongs to: its code block, or its message. It
 * stops at the first parent with real text in it, because going further would
 * offer up the whole conversation.
 */
export function textBesideButton(
  button: Element,
  hasPlaceholders: (text: string) => boolean,
): string {
  for (let el = button.parentElement; el !== null && el !== document.body; el = el.parentElement) {
    const blocks = el.querySelectorAll('pre');
    if (blocks.length === 1) {
      const block = blocks[0];
      return block?.querySelector('code')?.textContent ?? block?.textContent ?? '';
    }

    const text = textWithoutButtons(el);
    if (hasPlaceholders(text)) return el instanceof HTMLElement ? el.innerText : text;
    if (blocks.length > 1 || text.length >= MESSAGE_LENGTH) return '';
  }
  return '';
}

/** Offer to fill in the real values whenever text with placeholders is copied. */
export function installRestore({ session, enabled, onOffer }: RestoreOptions): () => void {
  const offer = (read: () => string): void => {
    failOpen(undefined, () => {
      if (session.known.size === 0 || !enabled()) return;
      const text = read();
      const count = session.countKnown(text);
      if (count > 0) onOffer(text, count);
    });
  };

  const onCopy = (event: Event): void => {
    offer(() => copiedSelection(event));
  };

  const onClick = (event: Event): void => {
    offer(() => {
      const target = event.composedPath()[0];
      const button = target instanceof Element ? target.closest('button, [role="button"]') : null;
      if (button === null) return '';

      const name = [
        button.getAttribute('aria-label'),
        button.getAttribute('title'),
        button.getAttribute('data-testid')?.replace(/[-_]/g, ' '),
        button.textContent,
      ].join(' ');
      if (!COPY_BUTTON.test(name)) return '';

      return textBesideButton(button, (text) => session.countKnown(text) > 0);
    });
  };

  window.addEventListener('copy', onCopy, true);
  window.addEventListener('click', onClick, true);
  return () => {
    window.removeEventListener('copy', onCopy, true);
    window.removeEventListener('click', onClick, true);
  };
}
