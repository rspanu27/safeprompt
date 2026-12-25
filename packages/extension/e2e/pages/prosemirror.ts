import { baseKeymap } from 'prosemirror-commands';
import { keymap } from 'prosemirror-keymap';
import { schema } from 'prosemirror-schema-basic';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

/** What ChatGPT (signed in) and Claude use. */
const view = new EditorView(document.getElementById('editor'), {
  state: EditorState.create({ schema, plugins: [keymap(baseKeymap)] }),
});

view.dom.id = 'prompt-textarea';
