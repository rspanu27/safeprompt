import { targetFromEvent } from './generic';
import type { SiteAdapter } from './types';

/** An adapter for a site whose message box can be found with a selector. */
export function composerAdapter(
  id: string,
  hosts: readonly string[],
  selectors: readonly string[],
): SiteAdapter {
  const composer = selectors.join(', ');

  return {
    id,
    matches: (url) => hosts.includes(url.hostname),

    // Only the message box. A paste into a search field or a custom
    // instructions form is not what this is for.
    resolveTarget(event) {
      const target = targetFromEvent(event);
      return target?.element.closest(composer) == null ? null : target;
    },

    hasComposer: (doc) => doc.querySelector(composer) !== null,
  };
}
