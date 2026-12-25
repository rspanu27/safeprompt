import { siteName } from '../labels';
import { Mark } from '../Mark';
import { ReportLinks } from '../ReportLinks';
import { NOTICE_CSS } from './styles';

export interface UnrecognisedNoticeProps {
  /** Adapter id of the site the paste happened on. */
  readonly site: string;
  readonly onDismiss: () => void;
}

/**
 * Shown when a paste goes into a text box on a page where SafePrompt can't
 * find the site's message box. It never takes focus: the user is in the middle
 * of typing somewhere else.
 */
export function UnrecognisedNotice({ site, onDismiss }: UnrecognisedNoticeProps) {
  return (
    <>
      <style>{NOTICE_CSS}</style>

      <div className="notice" role="status">
        <p className="title">
          <Mark />
          SafePrompt doesn&apos;t recognise this message box
        </p>
        <p className="why">
          Your paste was still checked. If this is the chat, {siteName(site)} has probably changed
          and SafePrompt needs an update to keep working reliably.
        </p>
        <p className="report">
          <ReportLinks site={site} />
        </p>
        <div className="actions">
          <button type="button" onClick={onDismiss}>
            Dismiss
          </button>
        </div>
      </div>
    </>
  );
}
