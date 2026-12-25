import { registerRichText } from '@lexical/rich-text';
import { createEditor } from 'lexical';

/** What Perplexity uses. */
const element = document.getElementById('editor');
if (element === null) throw new Error('no editor');
element.contentEditable = 'true';

const editor = createEditor({
  onError(error) {
    throw error;
  },
});
editor.setRootElement(element);
registerRichText(editor);
