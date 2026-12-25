// Imported rather than relying on WXT's auto-import, so the file typechecks
// without depending on generated declarations.
import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { resolveAdapter } from '../content/adapters';
import { installAttachmentCheck, type FileChoice, type FileDecision } from '../content/attachments';
import {
  cancelPaste,
  completePaste,
  installInterceptor,
  recoverPaste,
  type PasteDecision,
} from '../content/interceptor';
import { installRestore } from '../content/restore';
import { createSession } from '../content/session';
import {
  showDialog,
  showRestoreNotice,
  showUnrecognisedNotice,
  showWhatsNew,
} from '../content/show';
import { isStatusRequest, pageStatus } from '../content/status';
import { historyEntry, recordPaste, type PasteAction } from '../history/history';
import { policyFor } from '../settings/policy';
import { withAllowed } from '../settings/schema';
import { createSettingsCache, loadSettings, saveSettings } from '../settings/store';
import { localArea } from '../storage/browser';
import { installWhatsNew, pageInView } from '../whats-new/whats-new';

const INSERT_FAILED =
  'The editor did not accept the text, so nothing was pasted. You can copy the redacted version above by hand.';

export default defineContentScript({
  // The other sites are registered by the background script once the user has
  // allowed them, since a match here would ask everyone for access.
  matches: [
    'https://chatgpt.com/*',
    'https://chat.openai.com/*',
    'https://claude.ai/*',
    'https://gemini.google.com/*',
  ],

  // Before any page script runs, so the paste listener is registered ahead of
  // anything the page adds to window itself.
  runAt: 'document_start',

  main() {
    const settings = createSettingsCache(localArea);
    const session = createSession();
    const site = resolveAdapter(new URL(window.location.href)).id;
    let noticeShown = false;

    const record = (
      { result }: Pick<PasteDecision, 'result'>,
      from: string,
      action: PasteAction,
    ): void => {
      if (!settings.current().history) return;

      // Best effort. A full or unavailable storage area must not surface as an
      // error in the middle of the user's paste.
      recordPaste(localArea, historyEntry(result, from, action)).catch(() => undefined);
    };

    const allow = (value: string): boolean => {
      if (withAllowed(settings.current(), value) === null) return false;
      // Read again before writing: another tab may have changed something.
      loadSettings(localArea)
        .then((stored) => saveSettings(localArea, withAllowed(stored, value) ?? stored))
        .catch(() => undefined);
      return true;
    };

    const onHold = (decision: PasteDecision): void => {
      const { original, result, hidden } = decision;
      const summary = { result: result.findings.length > 0 ? result : (hidden ?? result) };

      showDialog({
        original,
        result,
        hidden,
        onAllow: allow,
        onError: () => {
          recoverPaste(decision);
        },
        onChoice: (choice) => {
          if (choice.action === 'cancelled') {
            cancelPaste(decision);
            record(summary, decision.site, 'cancelled');
            return undefined;
          }

          const text = choice.action === 'redacted' ? choice.text : original;
          // With nothing left to redact, it still leaves out the hidden links.
          if (!completePaste(decision, text, choice.action === 'original')) return INSERT_FAILED;

          if (choice.action === 'redacted') session.remember(text, result.placeholders);
          record(summary, decision.site, choice.action);
          return undefined;
        },
      });
    };

    const onHoldFile = (decision: FileDecision): Promise<FileChoice> =>
      new Promise((resolve) => {
        const { original, result } = decision;

        showDialog({
          original,
          result,
          fileName: decision.name,
          onAllow: allow,
          onError: () => {
            session.remember(result.redacted, result.placeholders);
            resolve(result.redacted);
          },
          onChoice: (choice) => {
            record(decision, decision.site, choice.action);
            if (choice.action === 'cancelled') resolve(null);
            else if (choice.action === 'original') resolve(original);
            else {
              session.remember(choice.text, result.placeholders);
              resolve(choice.text);
            }
            return undefined;
          },
        });
      });

    installAttachmentCheck({
      site,
      policy: () => {
        const current = settings.current();
        return { ...policyFor(current, site), files: current.files };
      },
      tokens: session,
      onHold: onHoldFile,
    });

    installInterceptor({
      policy: (id) => policyFor(settings.current(), id),
      tokens: session,
      onHold,
      // Once per page. These sites rarely reload, so that is about once per
      // tab, which is enough to be noticed without nagging.
      onUnrecognised: (id) => {
        if (noticeShown) return;
        noticeShown = true;
        showUnrecognisedNotice(id);
      },
    });

    installRestore({
      session,
      enabled: () => settings.current().enabled && settings.current().restore,
      onOffer: (copied, count) => {
        showRestoreNotice(count, () => navigator.clipboard.writeText(session.restore(copied)));
      },
    });

    installWhatsNew({
      area: localArea,
      ready: Promise.all([settings.ready, pageInView()]),
      enabled: () => policyFor(settings.current(), site).active,
      show: showWhatsNew,
    }).catch(() => undefined);

    // The popup asks what this page looks like, so it can say when it can't
    // find the message box instead of claiming all is well.
    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (isStatusRequest(message)) sendResponse(pageStatus());
    });
  },
});
