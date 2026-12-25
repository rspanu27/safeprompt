import { describe, expect, it, vi } from 'vitest';
import {
  MAX_FILE_BYTES,
  isTextFile,
  reviewFiles,
  type AttachmentOptions,
  type FileDecision,
} from './attachments';

const SECRET = 'AWS_ACCESS_KEY_ID=AKIA2E0RZXQ7MLPKWV3B\nHOST=db.internal';

const options = (onHold: AttachmentOptions['onHold']): AttachmentOptions => ({
  site: 'claude',
  policy: () => ({ active: true, files: true, threshold: 'medium', scan: {} }),
  tokens: {},
  onHold,
});

const file = (name: string, content: string, type = ''): File =>
  new File([content], name, { type });

describe('isTextFile', () => {
  it.each(['.env', '.env.production', 'app.log', 'id_rsa', 'config.yaml', 'main.ts', 'Dockerfile'])(
    'recognises %s by name',
    (name) => {
      expect(isTextFile(file(name, 'x'))).toBe(true);
    },
  );

  it('recognises a text type and leaves everything else alone', () => {
    expect(isTextFile(file('notes', 'x', 'text/plain'))).toBe(true);
    for (const name of ['photo.png', 'report.pdf', 'letter.docx', 'archive.zip', 'environment']) {
      expect(isTextFile(file(name, 'x')), name).toBe(false);
    }
  });
});

describe('reviewFiles', () => {
  it('replaces a file with the text that was chosen, under the same name', async () => {
    const seen: FileDecision[] = [];
    const [kept] = await reviewFiles(
      [file('prod.env', SECRET, 'text/plain')],
      options((decision) => {
        seen.push(decision);
        return Promise.resolve(decision.result.redacted);
      }),
    );

    expect(seen).toHaveLength(1);
    expect(kept?.name).toBe('prod.env');
    expect(kept?.type).toBe('text/plain');
    expect(await kept?.text()).toBe('AWS_ACCESS_KEY_ID=[AWS_KEY_1]\nHOST=[HOST_1]');
  });

  it('keeps the original file, or leaves it out, as asked', async () => {
    const risky = file('prod.env', SECRET);

    expect(
      await reviewFiles(
        [risky],
        options(() => Promise.resolve(SECRET)),
      ),
    ).toEqual([risky]);
    expect(
      await reviewFiles(
        [risky],
        options(() => Promise.resolve(null)),
      ),
    ).toEqual([]);
  });

  it('asks only about files that need it, one at a time and in order', async () => {
    const asked: string[] = [];
    let open = 0;
    const files = [
      file('a.env', SECRET),
      file('b.txt', 'nothing to see'),
      file('c.png', SECRET),
      file('d.env', SECRET),
    ];

    const kept = await reviewFiles(
      files,
      options(async (decision) => {
        open += 1;
        expect(open).toBe(1);
        asked.push(decision.name);
        await Promise.resolve();
        open -= 1;
        return decision.original;
      }),
    );

    expect(asked).toEqual(['a.env', 'd.env']);
    expect(kept).toEqual(files);
  });

  it('leaves binary and oversized files alone', async () => {
    const onHold = vi.fn();
    const files = [
      file('data.log', `\0\0${SECRET}`),
      file('big.log', `${SECRET}\n${'x'.repeat(MAX_FILE_BYTES)}`),
    ];

    expect(await reviewFiles(files, options(onHold))).toEqual(files);
    expect(onHold).not.toHaveBeenCalled();
  });
});
