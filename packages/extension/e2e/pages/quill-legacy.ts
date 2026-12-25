// @ts-expect-error -- 1.x has no type declarations of its own.
import Quill from 'quill-legacy';

/** The generation Gemini uses, with its hidden clipboard box. */
// eslint-disable-next-line @typescript-eslint/no-unsafe-call
new Quill('#editor');
