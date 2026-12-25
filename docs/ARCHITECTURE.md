# Architecture

SafePrompt has two main parts: a scanner that decides what in a piece of text is
sensitive, and a browser extension that decides when to run it and what to do
with the answer. Most of the logic is in the scanner, and the scanner has no
knowledge of browsers.

## Packages

| Package                 | Contents                                                                        |
| ----------------------- | ------------------------------------------------------------------------------- |
| `@safeprompt/core`      | The scanner. TypeScript with no runtime dependencies and no I/O.                |
| `@safeprompt/extension` | The Chrome MV3 extension: paste handling, the warning dialog, settings.         |
| `@safeprompt/eval`      | Labelled test samples, the accuracy measurement and the benchmark.              |
| `@safeprompt/demo`      | A static web page that runs the scanner, so it can be tried without installing. |

```mermaid
flowchart LR
  extension["extension"] --> core
  eval["eval"] --> core
  demo["demo"] --> core
  core["core<br/><i>no dependencies</i>"]
```

The other packages depend on `core`, and `core` depends on nothing. This is
enforced in three places:

- pnpm only lets a package import what its own `package.json` declares, so
  `core` can't start using a library by accident.
- `core` is compiled without the DOM type definitions and without Node's types.
  Using `document`, `window`, `fetch`, `atob` or `Buffer` in it is a compile
  error.
- An ESLint `no-restricted-imports` rule stops `core` from importing other
  workspace packages, and stops other packages from importing anything in `core`
  except through `src/index.ts`.

The packages import each other's TypeScript source directly. `core` has no build
step of its own; Vite, Vitest and `tsx` compile it wherever it is used, so
changes to it show up in the other packages straight away.

## Scanning

Everything goes through `scanText(input, options)`. It is synchronous and has no
side effects, so the same input and options always produce the same result.

```mermaid
flowchart TD
  A[input text] --> B[classify context]
  B --> C[run every detector]
  C --> D[drop disabled categories<br/>and allowlisted values]
  D --> E[resolve overlaps]
  E --> F[adjust severity for context]
  F --> G[score risk]
  F --> H[redact]
  G --> R[ScanResult]
  H --> R
```

### Findings

A `Finding` describes one piece of sensitive content: which detector found it,
what kind of thing it is, how serious it is, how confident the detector is, and
a list of reasons (`evidence`). It stores the position of the match in the
input, but not the matched text itself. Code that needs the value reads it out
of the input using that position. Because findings never contain the secret,
they can be counted, logged and stored safely, which is what allows the
extension to keep a history.

### Detectors

Each detector lives in its own file with its own tests, and is registered in
`detectors/index.ts`.

| Detector              | Severity | How it works                                                                       |
| --------------------- | -------- | ---------------------------------------------------------------------------------- |
| `private-key`         | critical | A PEM block, or whatever is there of one cut off at either end                     |
| `database-url`        | critical | Parses the connection string into user, password, host and database name           |
| `cloud-token`         | varies   | Known prefixes and lengths for about 25 providers' keys                            |
| `jwt`                 | high     | Decodes the header and checks it is JSON with an `alg` field                       |
| `url-credentials`     | high     | The password in `https://user:password@host`, and `Authorization` headers          |
| `password-assignment` | high     | A value given to a name containing `password`, `secret`, `api_key` and so on       |
| `credit-card`         | high     | Issuer, length, grouping and check digit, leaving out published test numbers       |
| `iban`                | medium   | Country, length and check digits                                                   |
| `private-ip`          | medium   | Checks each octet is in range, then compares against private and link-local ranges |
| `internal-hostname`   | medium   | Reserved suffixes like `.internal` and `.corp`, and Kubernetes service addresses   |
| `phone`               | low      | A country code, North American grouping, or a label such as `phone:`               |
| `email`               | low      | Address format, excluding documentation domains and credentials inside URLs        |

Most detectors use a regular expression to find candidates and then check the
candidate's structure: decoding the JWT header, parsing the connection string,
checking the IP octets. The structural check is what keeps the false positive
rate down.

`password-assignment` reads a value differently depending on where it is. In an
env file the value is everything up to the next space, in a query string it ends
at `&`, and in code it ends at punctuation. A value that ends too early leaves
the rest of a password in the text. Bare values that look like code, such as
`config.db.password` or `getPassword()`, are skipped.

Values that come from free text also go through a shared filter
(`detectors/shared/placeholders.ts`). It recognises template syntax such as
`${DB_PASSWORD}`, references like `process.env.API_KEY`, example keys from
vendor documentation, and dummy values like `xxxxxxxx`. It judges the whole value: `your-password-here` is
a dummy, and `fake-Hq7Kd0Lm2` is not. Documentation is full of these, and the filter is the reason a pasted README produces no findings.

### Overlapping findings

Detectors run independently, so a single `postgres://user:pw@host/db` is matched
by the connection string, password and hostname detectors at the same time.
Redacting all three would mangle the output. `resolveOverlaps` turns each run of
overlapping findings into one. The higher severity names it, then the longer
span, then the one that starts first, and finally the detector id so that the
result never depends on the order detectors are registered in. It records what
else matched, so the warning can still mention that a connection string contained
a password.

The result covers everything that any of them matched. It used to cover only the
winner's own span, which leaked: in `API_SECRET="sk_live_…:rest"` the Stripe key
won and `:rest` stayed in the text.

### Context

`classifyContext` guesses whether the input is JSON, an env file, a stack trace,
SQL, a log, source code or plain text. JSON is detected by trying to parse it.
The others are detected by looking at what fraction of the lines match a
pattern, checking the most specific types first, since a stack trace also
contains lines of code.

Context can raise a finding's severity but never lower it. Personal data and
infrastructure details found in a log or a stack trace are treated as more
serious than the same values in plain text. Lowering severity based on a guess
would mean occasionally missing a real leak, which is worse for this tool than
an extra warning. Each adjustment is added to the finding's evidence.

### Risk score

Each finding adds points based on its severity: 4 for low, 12 for medium, 30 for
high and 60 for critical. Repeated findings from the same detector at the same
severity are worth 0.6 times the previous one, so twenty email addresses don't
count as twenty separate problems. The total is mapped to a level (medium from
15, high from 35, critical from 70), and the final level is whichever is higher:
that level, or the severity of the worst single finding. The first rule lets
several medium findings add up to high. The second makes sure a single private
key is reported as critical even though its 60 points are below 70.

### Redaction

`redact` replaces each finding with a placeholder in one pass from left to
right, so earlier replacements can't shift the positions of later ones.
Placeholders are numbered per value within each type: the same email address
becomes `[EMAIL_1]` every time it appears, and a different one becomes
`[EMAIL_2]`. This keeps the text useful, because an assistant can still tell
which address or host is which. Connection strings are redacted one part at a
time so their structure is kept:

```
postgres://[DB_USER_1]:[DB_PASSWORD_1]@[DB_HOST_1]:5432/[DB_NAME_1]
```

A scan can be given the tokens from earlier ones. The same value then gets the
same token again, and a new value never gets one that is taken, so `[EMAIL_1]`
means one thing throughout a conversation.

`rehydrate` does the reverse and puts the original values back. `redactExcept`
redacts everything but the values the user unticked.

## The extension

```mermaid
sequenceDiagram
  participant U as User
  participant W as window listener<br/>(capture phase)
  participant E as Page editor
  participant M as Warning dialog<br/>(closed shadow root)
  U->>W: paste
  W->>W: scan, apply settings
  alt nothing at or above the threshold
    W-->>E: paste continues as normal
  else held
    W->>W: preventDefault + stopImmediatePropagation
    W->>M: show findings and redacted preview
    U->>M: choose
    M->>E: insert redacted or original text, or nothing
  end
```

### Catching the paste

The paste listener is added to `window` in the capture phase, from a content
script that runs at `document_start`, before any of the page's own scripts. That
puts it ahead of any listener the page or its editor adds.

Calling `preventDefault()` isn't enough to stop a paste on these sites.
ProseMirror, the editor ChatGPT and Claude use, reads the clipboard in its own
paste handler and inserts the text even if the event was cancelled. So when a
paste is held, the listener also calls `stopImmediatePropagation()` and the
editor never receives the event.

### Site adapters

Each supported site has an adapter. It matches the page's hostname against an
exact list (so `chatgpt.com.evil.test` isn't treated as ChatGPT) and checks that
the paste is going into the message box. Pastes into search fields or settings
forms are ignored. The code that inserts text is shared between the adapters,
because the sites all accept text in one of two ways:

- Rich text editors get the text as a paste event that SafePrompt dispatches
  itself, with the text attached as clipboard data. The editor handles it the
  way it handles the user's own paste, in a single edit. ProseMirror (ChatGPT
  and Claude) and Lexical (Perplexity) take it directly. The older Quill editor on Gemini handles a
  paste by moving focus to a hidden box and reading what the browser pasted
  there, so SafePrompt fills that box itself. The interceptor recognises these
  pastes and lets them through.

  An editor that ignores the event gets the text through
  `document.execCommand('insertText')` instead. That goes through the browser's
  own editing path, so the editor's state stays in sync, but it makes a
  separate edit for every line and the page reacts to each one. On ChatGPT a
  650-line paste took long enough that Chrome reported the page as
  unresponsive, which is why it is only the fallback.

- Textareas get text through the native `value` setter on the element's
  prototype, followed by an `input` event. This is needed for React-controlled
  fields to pick up the change.

The three optional sites are optional host permissions, asked for when the user
turns one on. Adding them to the required ones would make Chrome disable the
extension for every existing user until they accept. A background script
registers the content script for whichever of them are allowed.

### Files

Reading a file is asynchronous, and by the time it is read the page would have
it. So the event that delivers the file (`change`, `drop` or `paste`) is stopped,
the file is read and scanned, and then an equivalent event is dispatched with
either the same files or redacted copies. Events with no text file in them are
not touched. If anything fails, the original files are delivered.

### Links

Copying from a web page puts a formatted version on the clipboard next to the
plain text, and rich editors use it. A link in it can have a token in its address
that the plain text doesn't show, so those addresses are scanned as well. The
redacted version is always sent as plain text.

### Putting values back

The content script remembers what each placeholder it sent stands for, in memory
only. When the user copies text containing one, a notice offers to copy it again
with the real values. A selection is read directly. A page's own "Copy" button
writes to the clipboard from code that a content script can't observe, and
reading the clipboard would need another permission, so SafePrompt finds the code
block or message the button belongs to and uses its text.

Opening the warning dialog moves focus away from the editor and loses the
cursor position, so the selection is saved during the paste event and restored
before inserting.

### Announcing an update

`whats-new/release.ts` holds one version and what changed in it. After an update
that crosses that version, the background script stores it, and the content script
shows the notice until it is dismissed. A release that leaves the file alone shows
nothing. The text ships with the extension, so nothing is fetched. Chrome only
runs the new code in pages loaded after the update, so a chat that was already
open shows the notice once it is reloaded.

### Failing open

The sites can change their editors at any time, which would break an adapter.
All adapter code is wrapped by `failOpen`, and the paste is only cancelled once
everything that could throw has succeeded. If an adapter breaks, the paste goes
through as normal.

Once the paste is cancelled it can't be handed back, so if the dialog then fails
to open, the redacted text is pasted. That is the only version that neither loses
the paste nor sends something nobody agreed to.

Each adapter can tell whether its message box is on the page. If it isn't, the
site has probably been redesigned, and SafePrompt checks pastes into any text
area or rich editor instead. A small notice says so, once per page. Single-line
inputs are left out so that a login or search field doesn't set it off. The popup
asks the page the same question. If the page doesn't answer at all, the tab was open before the
extension was installed or updated, and the popup asks for a reload.

### The warning dialog

The dialog is rendered inside a closed shadow root. Page scripts get `null` when
they read `element.shadowRoot`, so they can't read the redacted preview, and the
page's CSS can't restyle the buttons. A page that could make "Paste original"
look like "Cancel" would be a real problem. Events from inside the dialog are
stopped at the shadow host, so the page's click tracking doesn't see which
button was pressed.

Escape and clicking outside the dialog both cancel. The dialog takes focus when
it opens and keeps Tab inside itself, so typing can't reach the editor behind
it.

### Settings and history

Settings are validated with zod one field at a time. If a stored value is
missing or invalid, only that field falls back to its default and the rest of
the user's settings are kept. The content script reads settings from an
in-memory cache that starts with the defaults (protection on) and is updated
when storage responds, because the decision about a paste has to be made before
storage could answer.

Both settings and history are kept in `chrome.storage.local`. Chrome's `sync`
storage was used at first, but it would copy the allowlist to every device
signed in to the user's Google account, and allowlist entries can be sensitive.

History records what kind of thing was found, on which site, and what the user
chose. It never records the pasted text. The site is stored as the adapter's
name rather than the page URL, because conversation URLs contain their own
identifiers. Only the latest 200 entries are kept.

## Testing and measurement

### Accuracy

`pnpm eval` scores each detector against 101 labelled samples. 55 contain secrets,
and 46 contain text chosen because it looks like secrets: README setup blocks,
git logs, UUIDs, lockfile hashes and minified JavaScript. Detectors are scored
on their own output rather than through the full pipeline, so one detector's
numbers aren't affected by another one winning an overlap. A finding counts as
correct if it overlaps the value, which says nothing about whether all of it was
redacted, so the full scanner is also run and any expected value it doesn't cover
completely is listed. The results are
written to [EVALUATION.md](EVALUATION.md). CI fails if precision, recall or
context classification accuracy drop below the committed baseline, or if the
committed report doesn't match what `pnpm eval` produces.

### Performance

`pnpm bench` times scans of realistic text from 1 KB to 1 MB, plus inputs
designed to make regular expressions backtrack, and fails if any median time
goes over its limit. On a laptop, a typical 10 KB paste takes about 4 ms and
1 MB takes about 250 ms. The limits in CI are several times higher than that to
allow for slower machines.

The first time the benchmark ran, it didn't finish. Two detectors took time
proportional to the square of the input length on long runs of letters, because
a match could start at any character and each attempt scanned to the end of the
run. Overlap resolution was also quadratic in the number of findings. A 1 MB
paste took over a second, and 100 KB of letters with no spaces would have
frozen the tab for around 16 seconds. The patterns now only start matching at
the beginning of a run, and the slow inputs stay in the benchmark so the problem
can't come back unnoticed.

### Tests

Unit tests are next to the code they test. Redaction and overlap resolution also
have property-based tests using fast-check, which check that:

- redacting and then rehydrating gives back the original text
- text outside the findings is unchanged
- each finding is replaced with a placeholder of its own type
- resolution never leaves overlapping findings, and covers exactly the characters
  the findings covered
- a random secret written in any of 13 formats leaves no piece of itself in the
  redacted text

To check that the tests actually catch bugs, I broke the code on purpose and ran
them. This showed that a bug in placeholder numbering went undetected, because
the random inputs almost never produced the case that triggers it. The
generators now favour short findings and repetitive text.

`pnpm e2e` loads the built extension into Chromium with Playwright and opens the
sites' real addresses. The tests answer those requests themselves, with pages
built around the editor libraries the sites use: ProseMirror, both generations of
Quill, Lexical and a React textarea. The two worst bugs so far, a frozen page on
long pastes and an unrecognised message box, only happened in a real browser with
a real editor. These tests don't notice when a site changes its own markup.

## Design decisions

- The scanner has its own package with no dependencies. It's the part that
  matters most for security, so it needs to be possible to test, benchmark and
  read it without a browser. The downside is writing some things by hand; `core`
  has its own base64url decoder because `atob` is only in the DOM type
  definitions and `Buffer` is only in Node's.
- Packages use each other's source instead of TypeScript project
  references. Project references help when builds are slow. With four small
  packages they would only add a build step and a `dist/` folder that can get
  out of date.
- TypeScript is pinned to 6.x. `typescript-eslint` doesn't support
  TypeScript 7 yet, and without it the type-aware lint rules stop running,
  including the ones that keep the packages separate. The pin is also a pnpm
  override, so a dependency can't pull in version 7 either.
- Structure checks on top of regular expressions. A regular expression finds
  candidates, and parsing or validation decides whether they count.
- Only pastes are checked. Typing, drag and drop and file uploads aren't. A
  paste is a single event with the whole text available at once, which makes it
  practical to check before anything is sent.
- The default threshold is medium. A single email address in plain text is
  let through, but the same address in a log is raised to medium and held.
  Stopping every paste that contains an email address would train people to
  click through the warning without reading it.
- Allowlist entries use `*` wildcards instead of regular expressions. Users
  can't write a slow regular expression by mistake, and each pattern must have
  at least four characters besides `*` so that `*` on its own can't turn the
  scanner off.
