import { composerAdapter } from './composer';

/**
 * Signed in, the composer is ProseMirror (`#prompt-textarea`, despite the
 * name). Signed out, ChatGPT serves a different build with a plain textarea.
 */
export const chatgptAdapter = composerAdapter(
  'chatgpt',
  ['chatgpt.com', 'www.chatgpt.com', 'chat.openai.com'],
  ['#prompt-textarea', 'div.ProseMirror[contenteditable="true"]', 'textarea[name="prompt"]'],
);
