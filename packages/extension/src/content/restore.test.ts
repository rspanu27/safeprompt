import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installRestore, type RestoreOptions } from './restore';
import { createSession } from './session';

const VALUES = new Map([
  ['[DB_HOST_1]', 'db-prod-01.internal'],
  ['[IP_1]', '10.0.4.17'],
]);

function sentSession() {
  const session = createSession();
  session.remember('connect to [DB_HOST_1] at [IP_1]', VALUES);
  return session;
}

let uninstall: (() => void) | undefined;
const onOffer = vi.fn();

function install(options: Partial<RestoreOptions> = {}): void {
  uninstall = installRestore({ session: sentSession(), enabled: () => true, onOffer, ...options });
}

beforeEach(() => {
  document.body.innerHTML = '';
  onOffer.mockReset();
});

afterEach(() => {
  uninstall?.();
});

function copyFrom(value: string): void {
  const field = document.createElement('textarea');
  field.value = value;
  document.body.appendChild(field);
  field.setSelectionRange(0, value.length);
  field.dispatchEvent(new Event('copy', { bubbles: true, composed: true }));
}

const clickOn = (selector: string): void => {
  document
    .querySelector(selector)
    ?.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
};

describe('createSession', () => {
  it('remembers only what was sent', () => {
    const session = createSession();
    session.remember('only [IP_1] was redacted', VALUES);
    expect([...session.known.keys()]).toEqual(['[IP_1]']);
  });

  it('puts values back and leaves unknown placeholders alone', () => {
    expect(sentSession().restore('ping [IP_1] from [IP_2]')).toBe('ping 10.0.4.17 from [IP_2]');
  });

  it('reserves placeholders already on the page', () => {
    document.body.textContent = 'an old reply about [EMAIL_4]';
    expect([...createSession().reserved()]).toEqual(['[EMAIL_4]']);
  });
});

describe('installRestore', () => {
  it('offers when copied text has placeholders it knows', () => {
    install();
    copyFrom('ssh [DB_HOST_1]');
    expect(onOffer).toHaveBeenCalledWith('ssh [DB_HOST_1]', 1);
  });

  it('says nothing for other text, unknown placeholders, or when switched off', () => {
    install();
    copyFrom('nothing here');
    copyFrom('[IP_9]');
    uninstall?.();

    install({ enabled: () => false });
    copyFrom('ssh [DB_HOST_1]');
    expect(onOffer).not.toHaveBeenCalled();
  });

  it('uses the code block a copy button belongs to', () => {
    install();
    document.body.innerHTML =
      '<div><div><span>bash</span><button aria-label="Copy code">x</button></div><pre><code>ping [IP_1]</code></pre></div>';
    clickOn('button');
    expect(onOffer).toHaveBeenCalledWith('ping [IP_1]', 1);
  });

  it('does not reach past a message without placeholders into the rest of the chat', () => {
    install();
    document.body.innerHTML = `<main>
      <article><p>use [IP_1]</p></article>
      <article><p>${'a reply with nothing to restore in it '.repeat(3)}</p>
        <button data-testid="copy-turn-action-button"></button></article></main>`;
    clickOn('button');
    expect(onOffer).not.toHaveBeenCalled();
  });

  it('ignores buttons that do something else', () => {
    install();
    document.body.innerHTML = '<div><p>use [IP_1]</p><button>Regenerate</button></div>';
    clickOn('button');
    expect(onOffer).not.toHaveBeenCalled();
  });
});
