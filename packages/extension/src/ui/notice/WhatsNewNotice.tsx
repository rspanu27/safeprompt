import { RELEASE } from '../../whats-new/release';
import { Mark } from '../Mark';
import { NOTICE_CSS } from './styles';

export interface WhatsNewNoticeProps {
  readonly onDismiss: () => void;
}

/** Shown on a supported site after an update that changed something worth knowing. */
export function WhatsNewNotice({ onDismiss }: WhatsNewNoticeProps) {
  return (
    <>
      <style>{NOTICE_CSS}</style>

      <div className="notice calm" role="status">
        <p className="title">
          <Mark />
          New in SafePrompt {RELEASE.version.replace(/\.0$/, '')}
        </p>
        <ul className="changes">
          {RELEASE.changes.map((change) => (
            <li key={change}>{change}</li>
          ))}
        </ul>
        <div className="actions">
          <button type="button" className="primary" onClick={onDismiss}>
            Got it
          </button>
        </div>
      </div>
    </>
  );
}
