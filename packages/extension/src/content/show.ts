import type { ScanResult } from '@safeprompt/core';
import { createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { RestoreNotice } from '../ui/notice/RestoreNotice';
import { UnrecognisedNotice } from '../ui/notice/UnrecognisedNotice';
import { WhatsNewNotice } from '../ui/notice/WhatsNewNotice';
import { WarningModal, type WarningModalProps } from '../ui/modal/WarningModal';
import { createModalHost, createNoticeHost, type ModalHost } from './host';

interface Shown {
  render(element: ReactElement): void;
  /** False if it was closed already. */
  close(): boolean;
}

function show(host: ModalHost, onError: () => void): Shown {
  let open = true;

  const close = (): boolean => {
    if (!open) return false;
    open = false;
    root.unmount();
    host.remove();
    return true;
  };

  // React renders later, so an error in the dialog can't be caught where it is
  // opened. Without this the page would be left with nothing showing and a
  // paste that is still being held.
  const root = createRoot(host.container, {
    onUncaughtError: () => {
      setTimeout(() => {
        if (close()) onError();
      });
    },
  });

  return {
    render: (element) => {
      root.render(element);
    },
    close,
  };
}

export type DialogChoice =
  | { readonly action: 'redacted'; readonly text: string }
  | { readonly action: 'original' }
  | { readonly action: 'cancelled' };

export interface DialogOptions extends Pick<
  WarningModalProps,
  'original' | 'fileName' | 'onAllow'
> {
  readonly result: ScanResult;
  readonly hidden?: ScanResult | null;
  /** Returns a message if the choice couldn't be carried out, which keeps the dialog open. */
  readonly onChoice: (choice: DialogChoice) => string | undefined;
  /** The dialog broke and is gone. */
  readonly onError: () => void;
}

export function showDialog({ onChoice, onError, ...content }: DialogOptions): void {
  const shown = show(createModalHost(), onError);
  let settled = false;

  const choose = (choice: DialogChoice): void => {
    if (settled) return;

    // Carry it out before closing: if the editor refuses, the dialog stays up
    // with the redacted text visible rather than vanishing with nothing pasted.
    if (choice.action !== 'cancelled') {
      const problem = onChoice(choice);
      if (problem !== undefined) {
        render(problem);
        return;
      }
      settled = true;
      shown.close();
      return;
    }

    settled = true;
    shown.close();
    onChoice(choice);
  };

  const cancel = (): void => {
    choose({ action: 'cancelled' });
  };

  function render(notice?: string): void {
    shown.render(
      createElement(WarningModal, {
        ...content,
        onPasteRedacted: (text: string) => {
          choose({ action: 'redacted', text });
        },
        onPasteOriginal: () => {
          choose({ action: 'original' });
        },
        onCancel: cancel,
        ...(notice === undefined ? {} : { notice }),
      }),
    );
  }

  render();
}

/** Long enough to read, short enough not to linger on a page it doesn't apply to. */
const NOTICE_MS = 20_000;

function showNotice(
  element: (close: () => void) => ReactElement,
  timeout: number | null = NOTICE_MS,
): () => void {
  const shown = show(createNoticeHost(), () => undefined);
  const close = (): void => {
    clearTimeout(timer);
    shown.close();
  };
  const timer = timeout === null ? undefined : setTimeout(close, timeout);
  shown.render(element(close));
  return close;
}

export function showUnrecognisedNotice(site: string): void {
  showNotice((onDismiss) => createElement(UnrecognisedNotice, { site, onDismiss }));
}

export function showRestoreNotice(count: number, onRestore: () => Promise<void>): void {
  showNotice((onDismiss) => createElement(RestoreNotice, { count, onRestore, onDismiss }));
}

/** Stays until it is dismissed, since it is only ever shown for one release. */
export function showWhatsNew(onDismiss: () => void): () => void {
  return showNotice(
    (close) =>
      createElement(WhatsNewNotice, {
        onDismiss: () => {
          close();
          onDismiss();
        },
      }),
    null,
  );
}
