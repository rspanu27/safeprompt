import { findTokens, rehydrate } from '@safeprompt/core';

/**
 * What each placeholder sent from this page stands for.
 *
 * In memory only, for as long as the page is open. Writing it to storage would
 * leave the user's secrets on disk, which is the one thing the extension
 * promises not to do, so reloading the page forgets it.
 */
export interface PlaceholderSession {
  /** Placeholders that were sent, and the values they replaced. */
  readonly known: ReadonlyMap<string, string>;
  /**
   * Placeholders visible on the page. After a reload the conversation still has
   * them but their values are gone, so they must not be given to new values.
   */
  readonly reserved: () => Iterable<string>;
  /** Remember the placeholders that ended up in the text that was sent. */
  remember(sent: string, placeholders: ReadonlyMap<string, string>): void;
  /** How many different placeholders in the text have a known value. */
  countKnown(text: string): number;
  restore(text: string): string;
}

export function createSession(doc: Document = document): PlaceholderSession {
  const known = new Map<string, string>();

  return {
    known,
    reserved: () => findTokens(doc.body.textContent),

    remember(sent, placeholders) {
      for (const token of findTokens(sent)) {
        const value = placeholders.get(token);
        if (value !== undefined) known.set(token, value);
      }
    },

    countKnown: (text) => [...findTokens(text)].filter((token) => known.has(token)).length,
    restore: (text) => rehydrate(text, known),
  };
}
