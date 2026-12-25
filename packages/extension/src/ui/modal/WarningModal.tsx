import {
  SEVERITY_RANK,
  redactExcept,
  redactedValues,
  splitRedacted,
  type RedactedValue,
  type ScanResult,
  type Severity,
} from '@safeprompt/core';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { CONTEXT_PHRASES, LEVEL_NAMES } from '../labels';
import { Mark } from '../Mark';
import { Meter } from '../Meter';
import { groupFindings } from './group';
import { maskValue } from './mask';
import { MODAL_CSS } from './styles';

/**
 * Written to describe what was found without sounding alarming, as the spec
 * asks for a professional tone.
 */
const HEADLINE: Record<Severity, (what: string) => string> = {
  low: (what) => `Some personal details in this ${what}`,
  medium: () => 'Worth checking before you send',
  high: (what) => `This ${what} contains sensitive data`,
  critical: (what) => `This ${what} contains credentials`,
};

/** More rows than this are folded away until asked for. */
const VALUES_SHOWN = 5;

export interface WarningModalProps {
  /** The text that was scanned. */
  readonly original: string;
  readonly result: ScanResult;
  /** Findings in link addresses that the text doesn't show. */
  readonly hidden?: ScanResult | null;
  /** Set when a file is being attached and not text being pasted. */
  readonly fileName?: string;
  /** Given the redacted text, with whatever the user chose to leave in. */
  readonly onPasteRedacted: (text: string) => void;
  readonly onPasteOriginal: () => void;
  readonly onCancel: () => void;
  /** Put a value on the allowlist. Returns false if it can't go there. */
  readonly onAllow?: (value: string) => boolean;
  /** Shown above the buttons, e.g. when the editor refused the text. */
  readonly notice?: string;
}

/**
 * The allowlist is stored as plain text, so only values that aren't secret in
 * themselves can be added from here.
 */
const canBeAllowed = ({ finding }: RedactedValue): boolean =>
  finding.category === 'infrastructure' ||
  finding.detectorId === 'email' ||
  finding.detectorId === 'phone';

export function WarningModal({
  original,
  result,
  hidden = null,
  fileName,
  onPasteRedacted,
  onPasteOriginal,
  onCancel,
  onAllow,
  notice,
}: WarningModalProps) {
  const panel = useRef<HTMLDivElement>(null);
  const primary = useRef<HTMLButtonElement>(null);
  const pressStartedOnBackdrop = useRef(false);

  const [kept, setKept] = useState<ReadonlySet<string>>(new Set());
  const [allowed, setAllowed] = useState<ReadonlySet<string>>(new Set());
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());

  const groups = useMemo(() => groupFindings(result.findings), [result]);
  const values = useMemo(() => redactedValues(original, result), [original, result]);
  const redacted = useMemo(() => redactExcept(original, result, kept), [original, result, kept]);

  const what = fileName === undefined ? 'paste' : 'file';
  const verb = fileName === undefined ? 'Paste' : 'Attach';
  const level =
    hidden !== null && SEVERITY_RANK[hidden.risk.level] > SEVERITY_RANK[result.risk.level]
      ? hidden.risk.level
      : result.risk.level;

  const setKeptFor = (token: string, keep: boolean): void => {
    const next = new Set(kept);
    if (keep) next.add(token);
    else next.delete(token);
    setKept(next);
  };

  const allow = (item: RedactedValue): void => {
    if (onAllow?.(item.value) !== true) return;
    setAllowed(new Set(allowed).add(item.token));
    setKeptFor(item.token, true);
  };

  useEffect(() => {
    // Without this, focus stays in the composer behind the modal and anything
    // typed goes into it. Enter then takes the safe option.
    primary.current?.focus();
  }, []);

  useEffect(() => {
    // Listen on window in the capture phase, so Escape works wherever focus is
    // and the page doesn't also receive it. Some of these sites use Escape too.
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopImmediatePropagation();
      onCancel();
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onCancel]);

  useEffect(() => {
    // A failed insertion restores focus to the editor first, so take it back.
    if (notice !== undefined) primary.current?.focus();
  }, [notice]);

  // Tab cycles through the modal's own controls rather than walking out into
  // the page behind it.
  const onPanelKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Tab' || panel.current === null) return;

    const controls = [...panel.current.querySelectorAll<HTMLElement>('button, input')];
    if (controls.length === 0) return;

    // Inside a shadow root, `document.activeElement` is the host, not the button.
    const root = panel.current.getRootNode() as Document | ShadowRoot;
    const index = controls.indexOf(root.activeElement as HTMLElement);
    const last = controls.length - 1;
    const next = event.shiftKey ? (index <= 0 ? last : index - 1) : index >= last ? 0 : index + 1;

    event.preventDefault();
    controls[next]?.focus();
  };

  // Only a click that both starts and ends on the backdrop cancels. Selecting
  // text in the preview and releasing outside the panel produces a click on the
  // backdrop too, and that should not throw the paste away.
  const onBackdropMouseDown = (event: MouseEvent): void => {
    pressStartedOnBackdrop.current = event.target === event.currentTarget;
  };

  const onBackdropClick = (event: MouseEvent): void => {
    const outside = pressStartedOnBackdrop.current && event.target === event.currentTarget;
    pressStartedOnBackdrop.current = false;
    if (outside) onCancel();
  };

  let bar = 0;

  return (
    <>
      <style>{MODAL_CSS}</style>

      <div className="backdrop" onMouseDown={onBackdropMouseDown} onClick={onBackdropClick}>
        <div
          ref={panel}
          className="panel"
          role="dialog"
          aria-modal="true"
          aria-labelledby="safeprompt-title"
          onKeyDown={onPanelKeyDown}
        >
          <header>
            <p className="brand">
              <Mark />
              SafePrompt held this {what}
            </p>
            <h1 id="safeprompt-title">{HEADLINE[level](what)}</h1>
            <p className="level">
              <Meter level={level} />
              <strong>{LEVEL_NAMES[level]}</strong>
              <span>{fileName ?? `in what looks like ${CONTEXT_PHRASES[result.context]}`}</span>
            </p>
          </header>

          <div className="body">
            {hidden !== null && (
              <p className="hidden-links">
                Links in the formatted version of this text have sensitive addresses that you
                can&apos;t see here:{' '}
                {groupFindings(hidden.findings)
                  .map((g) => g.name.toLowerCase())
                  .join(', ')}
                . {verb} redacted leaves the links out.
              </p>
            )}

            <h2 id="safeprompt-preview">As it would be sent</h2>
            <pre aria-labelledby="safeprompt-preview">
              {splitRedacted(redacted, result.placeholders.keys()).map((part, i) =>
                part.token ? (
                  <span
                    key={i}
                    className="bar"
                    style={{ animationDelay: `${Math.min(bar++, 12) * 40}ms` }}
                  >
                    {part.text}
                  </span>
                ) : (
                  part.text
                ),
              )}
            </pre>

            {groups.length > 0 && <h2>What was found</h2>}
            <ul className="findings">
              {groups.map((group) => {
                const items = values.filter((v) => v.finding.detectorId === group.detectorId);
                const shown = expanded.has(group.detectorId) ? items : items.slice(0, VALUES_SHOWN);

                return (
                  <li key={group.detectorId}>
                    <p className="finding-label">
                      <span>{group.name}</span>
                      <span className={`severity ${group.severity}`}>{group.severity}</span>
                    </p>
                    <p className="finding-why">{group.evidence.join('. ')}</p>

                    {shown.map((item) => (
                      <div className="value" key={item.token}>
                        <label>
                          <input
                            type="checkbox"
                            checked={!kept.has(item.token)}
                            onChange={(e) => {
                              setKeptFor(item.token, !e.target.checked);
                            }}
                          />
                          <span>
                            {item.finding.label} <code>{maskValue(item.value)}</code>
                            {item.count > 1 && ` (${item.count} times)`}
                          </span>
                        </label>
                        {allowed.has(item.token) ? (
                          <span className="allowed" role="status">
                            Always allowed
                          </span>
                        ) : (
                          onAllow !== undefined &&
                          kept.has(item.token) &&
                          canBeAllowed(item) && (
                            <button
                              type="button"
                              className="link"
                              onClick={() => {
                                allow(item);
                              }}
                            >
                              Always allow
                            </button>
                          )
                        )}
                      </div>
                    ))}

                    {items.length > shown.length && (
                      <button
                        type="button"
                        className="link"
                        onClick={() => {
                          setExpanded(new Set(expanded).add(group.detectorId));
                        }}
                      >
                        Show {items.length - shown.length} more
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {values.length > 0 && <p className="hint">Untick a value to send it as it is.</p>}
          </div>

          {notice !== undefined && (
            <p className="notice" role="alert">
              {notice}
            </p>
          )}

          <footer>
            <button type="button" className="subtle" onClick={onCancel}>
              Cancel
            </button>
            <button type="button" onClick={onPasteOriginal}>
              {verb} original
            </button>
            <button
              type="button"
              className="primary"
              ref={primary}
              onClick={() => {
                onPasteRedacted(redacted);
              }}
            >
              {verb} redacted
            </button>
          </footer>
        </div>
      </div>
    </>
  );
}
