# Changelog

## 1.1.0 (2026-12-25)

### Fixed

- "Paste redacted" could leave part of a secret in the text. It happened with a
  private key cut off before its last line, a database password given as a URL
  parameter or containing a `/`, and a value only part of which was a known key.
- Passwords containing something like `12345678`, `fake` or `sample` were taken
  for examples and skipped.
- If the warning can't be shown, the redacted text is pasted. Before, the paste
  was lost.
- Placeholders keep their meaning over several pastes in one chat. Before,
  `[EMAIL_1]` could stand for a different address each time.

### Added

- Put real values back: when you copy a reply that contains placeholders,
  SafePrompt offers to copy it with the values it replaced. They are kept in
  memory until the page is closed or reloaded.
- Choose what to redact. Each value in the warning has a checkbox, and
  addresses, hostnames, emails and phone numbers can be allowed for good.
- Text files are checked when you attach them, and so is text you drag in.
- Links whose address contains a secret are caught, even though the pasted text
  doesn't show the address.
- Pastes into a message box SafePrompt doesn't recognise are now checked too.
- Copilot, Perplexity and DeepSeek can be switched on in the settings. Chrome
  asks for access to each one when you do.
- After an update with something new in it, a notice on the chat page says what
  changed. It stays until you dismiss it, and small fixes don't show one.
- New detectors: payment cards, bank account numbers, phone numbers, passwords
  in URLs, and `Authorization` headers.
- Keys from about 20 more providers, including Google, Anthropic, GitLab, npm, Azure
  and Hugging Face, and passwords in XML, command lines, SQL and plain sentences.

### Changed

- The evaluation set grew from 49 to 101 samples and also checks what is left in
  the redacted text.
- The extension is tested in a real browser with the editors the sites use.

## 1.0.3 (2026-11-13)

- The contact address shown in the extension is now rspanu.dev@gmail.com.
- The icon's shield no longer pokes out of the bottom of its square.

## 1.0.2 (2026-10-23)

- Fixed the page freezing after choosing "Paste redacted" or "Paste original"
  on a long paste. The text used to go in one line at a time, and on ChatGPT a
  paste of a few hundred lines could take long enough for Chrome to call the
  page unresponsive. It now goes in as a single paste, the same way as pressing
  Ctrl+V.

## 1.0.1 (2026-10-10)

- The extension is now called "SafePrompt: Paste Protection for AI Chats" in the
  store and on the extensions page, and its description says "personal data"
  where it said "PII". Inside the extension it is still SafePrompt.

## 1.0.0 (2026-10-10)

The first stable release.

- SafePrompt now says when it isn't checking. If a paste goes into a text box on
  a page where it can't find the message box, a notice says that paste was not
  checked. It can be reported on GitHub, with the site and version filled in and
  nothing about the page or the paste, or by email to an address the notice
  shows and copies on click.
- The popup reports what is really happening in the tab: watching, no message
  box found, or that the tab needs a reload before pastes are checked.
- Scrollbars inside the warning dialog now follow dark mode.

## 0.2.1 (2026-09-23)

- New icon: a message with a line blacked out, behind a shield.
- Fixed pastes not being checked on ChatGPT when signed out. The signed-out
  page uses a different message box, which the extension did not recognise.

## 0.2.0 (2026-09-22)

- Redesigned the warning dialog around a preview of the text as it would be
  sent, with each replaced value shown as a black bar.
- Restyled the popup and settings page, with drawn switches and a risk meter in
  the history table. Both use bundled Atkinson Hyperlegible fonts, so no font is
  fetched from the web.
- Rebuilt the demo page: the text is highlighted where the scanner found
  something, a toggle shows it as it would be sent, and hovering a finding
  picks out its matches.
- Added `splitRedacted` to the core API, which splits redacted text into plain
  runs and placeholders for display.

## 0.1.0 (2026-09-19)

First release.

### Scanner

- Detects private keys, database connection strings, AWS, GitHub, Stripe, Slack
  and OpenAI keys, JSON Web Tokens, assigned secrets, private IP addresses,
  internal hostnames and email addresses.
- Checks the structure of a match where the format allows it: JWT headers are
  decoded, connection strings are parsed, PEM blocks must have a matching end
  line, and IP octets are range-checked.
- Ignores documentation placeholders, template syntax, environment variable
  references and example keys from vendor documentation.
- Resolves overlapping findings, classifies the type of content to raise
  severity in logs and stack traces, and gives a risk score with a breakdown.
- Redacts text while keeping its structure, uses the same placeholder for
  repeated values, and can put the original values back.

### Extension

- Holds pastes into the ChatGPT, Claude and Gemini message boxes when it finds
  something at or above the chosen risk level.
- Shows a warning dialog, inside a closed shadow root, with options to paste the
  redacted text, paste the original or cancel.
- Settings for the risk threshold, which categories to detect, each site, and an
  allowlist.
- Keeps a local history of held pastes that records what was found but never
  the text.

### Testing

- Accuracy measurement: 100% precision and 98.3% recall on 49 test samples,
  checked in CI against a stored baseline.
- A performance benchmark in CI, including inputs designed to make regular
  expressions slow.
- A demo page that runs the scanner in the browser.
