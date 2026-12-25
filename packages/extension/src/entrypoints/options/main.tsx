import { createRoot } from 'react-dom/client';
import { chromeSiteAccess } from '../../settings/site-access';
import { localArea } from '../../storage/browser';
import { Options } from '../../ui/options/Options';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/atkinson-hyperlegible-mono';
import '../../ui/pages.css';

const container = document.getElementById('root');

if (container !== null) {
  createRoot(container).render(
    <Options settingsArea={localArea} historyArea={localArea} access={chromeSiteAccess} />,
  );
}
