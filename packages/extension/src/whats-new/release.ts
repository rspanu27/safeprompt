/**
 * What the notice after an update says. A release that isn't worth
 * interrupting anyone for leaves this alone, and then nothing is shown.
 */
export const RELEASE = {
  version: '1.1.0',
  // Checking files comes first because it is on without being asked for.
  changes: [
    'Text files are checked when you attach them, and so is text you drag in.',
    'You can choose which values to redact, one by one.',
    'Copy a reply with placeholders in it, and SafePrompt offers to put your real values back.',
    'Copilot, Perplexity and DeepSeek can be turned on in the settings.',
    'It recognises payment cards, bank account and phone numbers, and keys from about 20 more providers.',
  ],
} as const;
