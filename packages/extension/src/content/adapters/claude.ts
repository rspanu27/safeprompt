import { composerAdapter } from './composer';

/** ProseMirror, marked with a test id rather than a stable class. */
export const claudeAdapter = composerAdapter(
  'claude',
  ['claude.ai', 'www.claude.ai'],
  ['div[contenteditable="true"].ProseMirror', '[data-testid="chat-input"]'],
);
