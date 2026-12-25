import { useState } from 'react';
import { Mark } from '../Mark';
import { NOTICE_CSS } from './styles';

export interface RestoreNoticeProps {
  /** How many different placeholders can be filled in. */
  readonly count: number;
  /** Put the text on the clipboard with the real values in it. */
  readonly onRestore: () => Promise<void>;
  readonly onDismiss: () => void;
}

/** Shown after copying text that contains placeholders from a redacted paste. */
export function RestoreNotice({ count, onRestore, onDismiss }: RestoreNoticeProps) {
  const [state, setState] = useState<'offer' | 'done' | 'failed'>('offer');

  const restore = (): void => {
    onRestore().then(
      () => {
        setState('done');
      },
      () => {
        setState('failed');
      },
    );
  };

  return (
    <>
      <style>{NOTICE_CSS}</style>

      <div className="notice calm" role="status">
        <p className="title">
          <Mark />
          {state === 'done' ? 'Copied with your real values' : 'You copied placeholders'}
        </p>
        <p className="why">
          {state === 'offer' &&
            `SafePrompt redacted ${count === 1 ? 'one value' : `${count} values`} in this text and can put ${count === 1 ? 'it' : 'them'} back.`}
          {state === 'done' && 'Paste it where you need it. The chat still has the placeholders.'}
          {state === 'failed' && 'The clipboard is not available, so nothing was changed.'}
        </p>
        <div className="actions">
          <button type="button" onClick={onDismiss}>
            {state === 'offer' ? 'Keep as it is' : 'Close'}
          </button>
          {state === 'offer' && (
            <button type="button" className="primary" onClick={restore}>
              Copy with real values
            </button>
          )}
        </div>
      </div>
    </>
  );
}
