import { composerAdapter } from './composer';

/**
 * Copilot and DeepSeek only show their chat to people who are signed in, so
 * these match any multi-line field and not one particular box.
 */
const ANY_TEXT_BOX = ['textarea', '[contenteditable="true"]'];

export const copilotAdapter = composerAdapter(
  'copilot',
  ['copilot.com', 'copilot.cloud.microsoft'],
  ANY_TEXT_BOX,
);

export const deepseekAdapter = composerAdapter('deepseek', ['chat.deepseek.com'], ANY_TEXT_BOX);

/** Lexical, with no id or test id to go by. */
export const perplexityAdapter = composerAdapter(
  'perplexity',
  ['www.perplexity.ai'],
  ['[data-lexical-editor="true"][contenteditable="true"]'],
);
