import { scanText } from '@safeprompt/core';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WarningModal } from './WarningModal';

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean;
}

const PASTE = 'DATABASE_URL=postgres://svc:Hq7Kd0Lm2Pn9@db-prod-01.internal:5432/orders';

let container: HTMLElement;
let root: Root;

interface RenderOptions {
  redacted?: (text: string) => void;
  allow?: (value: string) => boolean;
  hidden?: string;
  fileName?: string;
  original?: () => void;
  cancel?: () => void;
  notice?: string;
  text?: string;
}

function render(options: RenderOptions = {}) {
  act(() => {
    root.render(
      <WarningModal
        original={options.text ?? PASTE}
        result={scanText(options.text ?? PASTE)}
        hidden={options.hidden === undefined ? null : scanText(options.hidden)}
        onPasteRedacted={options.redacted ?? (() => undefined)}
        onPasteOriginal={options.original ?? (() => undefined)}
        onCancel={options.cancel ?? (() => undefined)}
        {...(options.notice === undefined ? {} : { notice: options.notice })}
        {...(options.allow === undefined ? {} : { onAllow: options.allow })}
        {...(options.fileName === undefined ? {} : { fileName: options.fileName })}
      />,
    );
  });
}

const tab = (shiftKey = false): void => {
  act(() => {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true }),
    );
  });
};

const buttonLabelled = (name: string): HTMLButtonElement | undefined =>
  [...container.querySelectorAll('button')].find((b) => b.textContent === name);

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

describe('WarningModal', () => {
  it('states the risk level and what the paste looks like', () => {
    render();
    expect(container.textContent).toContain('Critical risk');
    expect(container.textContent).toContain('looks like an env file');
  });

  it('draws each placeholder as a bar', () => {
    render();
    const bars = [...container.querySelectorAll('pre .bar')].map((b) => b.textContent);

    expect(bars).toContain('[DB_PASSWORD_1]');
    expect(bars).not.toContain('postgres://');
  });

  it('names what was found, including the parts of a grouped finding', () => {
    render();
    expect(container.textContent).toContain('Database connection string');
    expect(container.textContent).toContain('Database password');
  });

  it('explains why each finding fired', () => {
    render();
    expect(container.textContent).toContain('Component of a database connection string');
  });

  it('shows the redacted text, not the original', () => {
    render();
    const preview = container.querySelector('pre')?.textContent ?? '';

    expect(preview).toContain('[DB_PASSWORD_1]');
    expect(preview).not.toContain('Hq7Kd0Lm2Pn9');
  });

  it('keeps the structure of the redacted string readable', () => {
    render();
    const preview = container.querySelector('pre')?.textContent ?? '';

    expect(preview).toContain('postgres://');
    expect(preview).toContain(':5432/');
  });

  it('offers all three choices', () => {
    render();
    const labels = [...container.querySelectorAll('button')].map((b) => b.textContent);

    expect(labels).toEqual(['Cancel', 'Paste original', 'Paste redacted']);
  });

  it('reports which choice was made', () => {
    const redacted = vi.fn();
    const original = vi.fn();
    const cancel = vi.fn();

    render({ redacted, original, cancel });

    act(() => buttonLabelled('Paste redacted')?.click());
    act(() => buttonLabelled('Paste original')?.click());
    act(() => buttonLabelled('Cancel')?.click());

    expect(redacted).toHaveBeenCalledOnce();
    expect(original).toHaveBeenCalledOnce();
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('is announced as a dialog', () => {
    render();
    const dialog = container.querySelector('[role="dialog"]');

    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-labelledby')).toBe('safeprompt-title');
  });

  it('cancels on Escape', () => {
    const cancel = vi.fn();
    render({ cancel });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(cancel).toHaveBeenCalledOnce();
  });

  it('keeps Escape from reaching the page', () => {
    const page = vi.fn();
    document.addEventListener('keydown', page);
    render();

    act(() => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(page).not.toHaveBeenCalled();
    document.removeEventListener('keydown', page);
  });

  it('ignores other keys', () => {
    const cancel = vi.fn();
    render({ cancel });

    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    });

    expect(cancel).not.toHaveBeenCalled();
  });

  it('stops listening for Escape once closed', () => {
    const cancel = vi.fn();
    render({ cancel });

    act(() => {
      root.unmount();
    });
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

    expect(cancel).not.toHaveBeenCalled();
    root = createRoot(container);
  });

  it('cancels on a click outside the panel', () => {
    const cancel = vi.fn();
    render({ cancel });
    const backdrop = container.querySelector('.backdrop');

    act(() => {
      backdrop?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      backdrop?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(cancel).toHaveBeenCalledOnce();
  });

  it('does not cancel on a click inside the panel', () => {
    const cancel = vi.fn();
    render({ cancel });
    const preview = container.querySelector('pre');

    act(() => {
      preview?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      preview?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(cancel).not.toHaveBeenCalled();
  });

  it('does not cancel when a text selection is dragged out of the panel', () => {
    // Pressing inside the preview and releasing over the backdrop produces a
    // click targeted at the backdrop. Throwing the paste away for that would be
    // infuriating.
    const cancel = vi.fn();
    render({ cancel });

    act(() => {
      container.querySelector('pre')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      container
        .querySelector('.backdrop')
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(cancel).not.toHaveBeenCalled();
  });

  it('takes focus so typing does not reach the composer behind it', () => {
    render();
    expect(document.activeElement?.textContent).toBe('Paste redacted');
  });

  it('shows one row for a connection string, not one per part', () => {
    render();
    const rows = container.querySelectorAll('.findings > li');

    expect(rows).toHaveLength(1);
    expect(rows[0]?.textContent).toContain('Database connection string');
  });

  it('keeps Tab inside the modal, wrapping from last to first', () => {
    render();
    expect(document.activeElement?.textContent).toBe('Paste redacted');

    tab();
    expect(document.activeElement).toBe(container.querySelector('.panel input'));
  });

  it('wraps Shift+Tab from first to last', () => {
    render();
    tab();
    tab(true);

    expect(document.activeElement?.textContent).toBe('Paste redacted');
  });

  it('reaches every control before coming back to where it started', () => {
    render();
    const controls = container.querySelectorAll('.panel button, .panel input').length;
    const seen = new Set<Element | null>();
    for (let i = 0; i < controls; i += 1) {
      tab();
      seen.add(document.activeElement);
    }

    expect(seen.size).toBe(controls);
    expect(document.activeElement?.textContent).toBe('Paste redacted');
  });

  it('shows a notice when one is given, announced to assistive tech', () => {
    render({ notice: 'The editor did not accept the text.' });
    const notice = container.querySelector('[role="alert"]');

    expect(notice?.textContent).toBe('The editor did not accept the text.');
  });

  it('shows no notice by default', () => {
    render();
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it('ships its own styles so it does not depend on the page', () => {
    render();
    expect(container.querySelector('style')?.textContent).toContain('.panel');
  });

  describe('choosing what to redact', () => {
    const TWO = 'ask dana@acme.io about 10.0.4.17 and lee@acme.io';

    const box = (label: string): HTMLInputElement | null | undefined =>
      [...container.querySelectorAll('.value')]
        .find((v) => v.textContent.includes(label))
        ?.querySelector('input');

    const toggle = (label: string): void => {
      act(() => box(label)?.click());
    };

    it('leaves an unticked value in, and keeps the other placeholders the same', () => {
      const redacted = vi.fn();
      render({ text: TWO, redacted });

      toggle('da••••••io');
      expect(container.querySelector('pre')?.textContent).toBe(
        'ask dana@acme.io about [IP_1] and [EMAIL_2]',
      );

      act(() => buttonLabelled('Paste redacted')?.click());
      expect(redacted).toHaveBeenCalledWith('ask dana@acme.io about [IP_1] and [EMAIL_2]');
    });

    it('redacts it again when ticked', () => {
      render({ text: TWO });
      toggle('da••••••io');
      toggle('da••••••io');

      expect(container.querySelector('pre')?.textContent).not.toContain('dana@acme.io');
    });

    it('never shows a whole secret until the user chooses to send it', () => {
      render();
      expect(container.textContent).not.toContain('Hq7Kd0Lm2Pn9');
    });

    it('offers to always allow an address, once it is unticked', () => {
      const allow = vi.fn(() => true);
      render({ text: TWO, allow });
      expect(buttonLabelled('Always allow')).toBeUndefined();

      toggle('10••••••17');
      act(() => buttonLabelled('Always allow')?.click());

      expect(allow).toHaveBeenCalledWith('10.0.4.17');
      expect(container.textContent).toContain('Always allowed');
    });

    it('does not offer that for a secret, which would then be stored', () => {
      render({ text: 'password=Hq7Kd0Lm2Pn9', allow: () => true });
      toggle('Hq••••••n9');

      expect(container.querySelector('pre')?.textContent).toContain('Hq7Kd0Lm2Pn9');
      expect(buttonLabelled('Always allow')).toBeUndefined();
    });

    it('folds a long list away until asked', () => {
      render({ text: Array.from({ length: 8 }, (_, i) => `u${i}@acme.io`).join(' ') });
      expect(container.querySelectorAll('.value')).toHaveLength(5);

      act(() => buttonLabelled('Show 3 more')?.click());
      expect(container.querySelectorAll('.value')).toHaveLength(8);
    });
  });

  it('explains a paste held only for its link addresses', () => {
    render({ text: 'see the dashboard', hidden: 'https://acme.io?access_token=Zk3Rw8Tn5Yb2Hc7J' });

    expect(container.textContent).toContain('High risk');
    expect(container.textContent).toContain('sensitive addresses');
    expect(container.textContent).not.toContain('Zk3Rw8Tn5Yb2Hc7J');
    expect(container.textContent).not.toContain('What was found');
  });

  it('talks about attaching when it is a file', () => {
    render({ fileName: 'prod.env' });

    expect(container.textContent).toContain('SafePrompt held this file');
    expect(container.textContent).toContain('prod.env');
    expect(buttonLabelled('Attach redacted')).toBeDefined();
    expect(buttonLabelled('Attach original')).toBeDefined();
  });
});
