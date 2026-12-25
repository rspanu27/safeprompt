import { scanText } from '@safeprompt/core';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../ui/testing';
import { showDialog, type DialogChoice } from './show';

const breakDialog = vi.hoisted(() => ({ value: false }));

vi.mock('../ui/modal/group', async (load) => {
  const real = await load<typeof import('../ui/modal/group')>();
  return {
    groupFindings: (...args: Parameters<typeof real.groupFindings>) => {
      if (breakDialog.value) throw new Error('dialog broke');
      return real.groupFindings(...args);
    },
  };
});

const TEXT = 'password=Hq7Kd0Lm2Pn9';
const host = (): Element | null => document.getElementById('safeprompt-host');

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  document.body.innerHTML = '';
  breakDialog.value = false;
});

afterEach(settle);

async function open(onChoice: (choice: DialogChoice) => string | undefined, onError = vi.fn()) {
  act(() => {
    showDialog({ original: TEXT, result: scanText(TEXT), onChoice, onError });
  });
  await settle();
}

const press = (key: string): void => {
  act(() => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
};

describe('showDialog', () => {
  it('closes and reports once when cancelled', async () => {
    const onChoice = vi.fn(() => undefined);
    await open(onChoice);
    expect(host()).not.toBeNull();

    press('Escape');
    press('Escape');
    expect(host()).toBeNull();
    expect(onChoice).toHaveBeenCalledExactlyOnceWith({ action: 'cancelled' });
  });

  it('reports an error in the dialog itself, and takes it off the page', async () => {
    breakDialog.value = true;
    // In its test mode, React throws the error here and never reports it.
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
    const onError = vi.fn();
    const onChoice = vi.fn(() => undefined);
    showDialog({ original: TEXT, result: scanText(TEXT), onChoice, onError });

    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledOnce();
    });
    expect(onChoice).not.toHaveBeenCalled();
    expect(host()).toBeNull();
  });
});
