import { composerAdapter } from './composer';

/** Quill, inside an Angular component. */
export const geminiAdapter = composerAdapter(
  'gemini',
  ['gemini.google.com'],
  ['rich-textarea .ql-editor', 'div.ql-editor[contenteditable="true"]'],
);
