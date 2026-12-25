import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useDropzone } from 'react-dropzone';

/**
 * A controlled textarea, as on ChatGPT signed out, with the file handling most
 * React sites use. Whatever the page receives is written out for the test.
 */
function Composer() {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<string[]>([]);

  const { getRootProps, getInputProps } = useDropzone({
    noClick: true,
    onDrop: (dropped) => {
      void Promise.all(dropped.map(async (f) => `${f.name}=${await f.text()}`)).then((read) => {
        setFiles((before) => [...before, ...read]);
      });
    },
  });

  return (
    <div {...getRootProps({ id: 'dropzone', style: { padding: 40, background: '#eee' } })}>
      <textarea
        name="prompt"
        rows={6}
        cols={60}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
        }}
      />
      <input {...getInputProps({ id: 'picker' })} />
      <output id="state">{text}</output>
      <pre id="files">{JSON.stringify(files)}</pre>
    </div>
  );
}

const root = document.getElementById('editor');
if (root !== null) createRoot(root).render(<Composer />);
