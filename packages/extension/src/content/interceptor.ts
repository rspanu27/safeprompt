import { scanText, severityAtLeast, type ScanOptions, type ScanResult } from '@safeprompt/core';
import { policyFor, type PastePolicy } from '../settings/policy';
import { DEFAULT_SETTINGS } from '../settings/schema';
import { resolveAdapter } from './adapters';
import { targetFromEvent } from './adapters/generic';
import type { PasteTarget, SiteAdapter } from './adapters/types';
import { failOpen } from './guard';
import { hiddenLinks } from './hidden-links';
import {
  captureSelection,
  insertText,
  isOwnPaste,
  selectionAtPoint,
  type SelectionSnapshot,
} from './insert';

export interface PasteDecision {
  /** Exactly what was on the clipboard, so "paste original" needs no round-trip. */
  readonly original: string;
  /** The formatted version, if there was one. Only used for "paste original". */
  readonly html: string;
  readonly result: ScanResult;
  /** Findings in link addresses the plain text doesn't show, if there are any. */
  readonly hidden: ScanResult | null;
  /** Adapter id, e.g. `claude`. Recorded in history instead of the URL. */
  readonly site: string;
  readonly target: PasteTarget;
  readonly selection: SelectionSnapshot;
}

export interface InterceptorOptions {
  /** Called when a paste is held. The paste is already cancelled by this point. */
  readonly onHold: (decision: PasteDecision) => void;
  /**
   * Called when a paste goes into a text box on a page where the site's adapter
   * can't find its message box. The paste is checked all the same.
   */
  readonly onUnrecognised?: (site: string) => void;
  /** Read at the moment of each paste, so settings changes apply immediately. */
  readonly policy?: (site: string) => PastePolicy;
  /** Placeholders already used on this page. */
  readonly tokens?: Pick<ScanOptions, 'known' | 'reserved'>;
  readonly location?: URL;
}

const defaultPolicy = (site: string): PastePolicy => policyFor(DEFAULT_SETTINGS, site);

/**
 * The field this is going into, if it is one to check.
 *
 * Anything that isn't the message box is normally left alone: a search field,
 * say. But if the page has no message box the adapter knows, the site has
 * probably changed, and the text box being pasted into may well be the new one.
 * A message box is never a single-line input, so those stay out of it.
 */
function resolveField(
  event: Event,
  adapter: SiteAdapter,
): { target: PasteTarget; recognised: boolean } | null {
  const composer = adapter.resolveTarget(event);
  if (composer !== null) return { target: composer, recognised: true };

  const target = targetFromEvent(event);
  if (target === null || target.element instanceof HTMLInputElement) return null;
  return adapter.hasComposer(document) ? null : { target, recognised: false };
}

/**
 * Decide whether to hold a paste, or text being dropped.
 *
 * Returns the decision if it was cancelled, or null if it was allowed through.
 * Everything that could throw is wrapped, so if something fails the paste is
 * let through and the user doesn't lose it.
 */
export function handlePaste(
  event: ClipboardEvent | DragEvent,
  options: InterceptorOptions,
): PasteDecision | null {
  // The paste SafePrompt makes once the user has chosen. Holding it again would
  // bring the dialog straight back.
  if (isOwnPaste(event)) return null;

  const decision = failOpen<PasteDecision | null>(null, () => {
    const data = 'dataTransfer' in event ? event.dataTransfer : event.clipboardData;
    const text = data?.getData('text/plain') ?? '';
    const html = data?.getData('text/html') ?? '';
    if (text.trim().length === 0) return null;

    const adapter = resolveAdapter(options.location ?? new URL(window.location.href));
    const policy = (options.policy ?? defaultPolicy)(adapter.id);
    if (!policy.active) return null;

    const field = resolveField(event, adapter);
    if (field === null) return null;
    if (!field.recognised) {
      failOpen(undefined, () => options.onUnrecognised?.(adapter.id));
    }

    const isHeld = (r: ScanResult): boolean =>
      r.findings.length > 0 && severityAtLeast(r.risk.level, policy.threshold);

    const scan = { ...policy.scan, ...options.tokens };
    const result = scanText(text, scan);
    // Only a rich editor uses the formatted version.
    const links =
      field.target.kind === 'contenteditable'
        ? failOpen<string[]>([], () => hiddenLinks(html, text))
        : [];
    const linkResult = links.length > 0 ? scanText(links.join('\n'), scan) : null;
    const hidden = linkResult !== null && isHeld(linkResult) ? linkResult : null;

    if (!isHeld(result) && hidden === null) return null;

    return {
      original: text,
      html,
      result,
      hidden,
      site: adapter.id,
      target: field.target,
      selection:
        'dataTransfer' in event
          ? selectionAtPoint(field.target, event.clientX, event.clientY)
          : captureSelection(field.target),
    };
  });

  if (decision === null) return null;

  // Only now, once everything that could fail has succeeded. Cancelling is not
  // enough on its own: ProseMirror reads the clipboard in its own paste handler
  // and ignores defaultPrevented, so the editor has to never see the event.
  event.preventDefault();
  event.stopImmediatePropagation();

  try {
    options.onHold(decision);
  } catch {
    recoverPaste(decision);
  }

  return decision;
}

/**
 * For when the dialog can't be shown. The paste is already cancelled, so
 * without this it would vanish. The redacted text is the only version that is
 * safe to put in without asking.
 */
export function recoverPaste(decision: PasteDecision): void {
  completePaste(decision, decision.result.redacted);
}

/**
 * Put text into the editor the paste was aimed at.
 *
 * The user has already chosen at this point, so a failure here loses their
 * text. Returning false lets the caller say so rather than failing silently.
 *
 * `formatted` sends the clipboard's formatted version along, links included, so
 * it is only for the untouched original.
 */
export function completePaste(decision: PasteDecision, text: string, formatted = false): boolean {
  return failOpen(false, () => {
    decision.selection.restore();
    return insertText(decision.target, text, formatted ? decision.html : '');
  });
}

/** Leave the editor as it was, with focus and caret back where the user left them. */
export function cancelPaste(decision: PasteDecision): void {
  failOpen(undefined, () => {
    decision.selection.restore();
  });
}

export function installInterceptor(options: InterceptorOptions): () => void {
  // Text dragged from the page itself is already there, usually being moved
  // around inside the message box.
  let dragFromPage = false;

  const listeners: readonly (readonly [string, (event: Event) => void])[] = [
    ['paste', (event) => handlePaste(event as ClipboardEvent, options)],
    [
      'drop',
      (event) => {
        if (!dragFromPage) handlePaste(event as DragEvent, options);
        dragFromPage = false;
      },
    ],
    ['dragstart', () => (dragFromPage = true)],
    ['dragend', () => (dragFromPage = false)],
  ];

  // Window, capture phase: the first point in the event's path, ahead of every
  // document and element listener the page or its editor registers, whatever
  // order they were added in.
  for (const [type, listener] of listeners) window.addEventListener(type, listener, true);

  return () => {
    for (const [type, listener] of listeners) window.removeEventListener(type, listener, true);
  };
}
