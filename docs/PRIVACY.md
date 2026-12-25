# Privacy

SafePrompt doesn't send anything anywhere. The extension makes no network
requests of any kind: no analytics, no telemetry and no error reporting. All
scanning happens in your browser.

There is one link out. If SafePrompt can't find the message box on a page, it
offers to report that on GitHub. Nothing happens unless you click it, and
nothing is sent until you submit the issue yourself. The issue starts with the
site's name, the SafePrompt version and two questions for you to answer. It
doesn't include the page address or anything you pasted.

The same notice shows a contact email address. Clicking it copies the address to
your clipboard and does nothing else.

## What it reads

When you paste or drop text into the message box on a supported site, SafePrompt
reads it from the event and scans it in memory. That includes the addresses of
links in formatted text. Text files up to 1 MB are read and scanned the same way
when you attach them; other files are not opened. You can turn file checking off
on the settings page.

If the warning appears, the text stays in memory until you choose an option. If
you choose the redacted version, SafePrompt also remembers which value each
placeholder stands for, so it can put the values back when you copy a reply. The
page can't read them. They are only ever in memory, and they are gone when you
close or reload the page. You can turn this off on the settings page.

To know when to offer that, SafePrompt looks at the text you copy on a supported
site while it has placeholders to fill in. It puts something on your clipboard
only when you click "Copy with real values". It never reads your clipboard on
its own.

SafePrompt doesn't run on any other site, so pastes elsewhere are never read.

## What it stores

| What                   | Where                  | Contents                                                                             |
| ---------------------- | ---------------------- | ------------------------------------------------------------------------------------ |
| Settings               | `chrome.storage.local` | Your switches, the threshold, per-site settings and allowlist patterns               |
| History of held pastes | `chrome.storage.local` | Time, site, risk level, how many of each kind of finding, and which option you chose |
| Update notice          | `chrome.storage.local` | The version whose changes you haven't been shown yet, until you dismiss the notice   |

Pasted text is never stored, with one exception that you make yourself: clicking
"Always allow" in the warning saves that value as an allowlist pattern. It is
offered for addresses, hostnames, emails and phone numbers, and never for
passwords or keys. The history might record, for example, that a
database connection string was found on Claude and you chose the redacted
version. It doesn't store the connection string or the page address. It keeps
the most recent 200 entries, and you can clear it or turn it off on the
settings page.

Everything is stored in Chrome's local storage, on this device only. It isn't
synced to your other devices, including when you use Chrome sync, because
allowlist entries can be sensitive. This means you need to set up SafePrompt
separately on each computer.

## Permissions

| Permission                                                         | Why it's needed                          |
| ------------------------------------------------------------------ | ---------------------------------------- |
| `storage`                                                          | To save your settings and history        |
| `scripting`                                                        | To run on the optional sites you turn on |
| `chatgpt.com`, `chat.openai.com`, `claude.ai`, `gemini.google.com` | To see pastes on these sites             |

Copilot (`copilot.com`, `copilot.cloud.microsoft`), Perplexity
(`www.perplexity.ai`) and DeepSeek (`chat.deepseek.com`) are optional. SafePrompt
has no access to them until you turn one on and Chrome asks you to allow it.

SafePrompt doesn't ask for `<all_urls>`, `tabs` or `clipboardRead`.

## The demo page

The online demo is a static web page. The text you type into it is scanned by
code running in the page and isn't sent anywhere. The page is hosted on GitHub
Pages, which keeps the usual server logs of page requests (see GitHub's privacy
statement for details). The page has no analytics of its own.

## Checking this yourself

The full source code is at
[github.com/rspanu27/safeprompt](https://github.com/rspanu27/safeprompt).
