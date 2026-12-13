// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test finding 1: a weak PIN gets a specific message with the
// reason, not the general "A value is not permitted."
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SetPin, pinProblem } from '../src/screens/pin';
import { setLang, t } from '../src/i18n';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

async function setPin(v: string) {
  await act(async () => render(<SetPin />, root));
  for (const id of ['#set-pin', '#set-again']) {
    const e = root.querySelector(id) as HTMLInputElement;
    await act(async () => {
      e.value = v;
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }
  await act(async () => {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('weak PIN message', () => {
  it('finds the same rules as internal/auth ValidatePIN', () => {
    for (const p of ['123456', '654321', '1234567890', '9876543210', 'abcdef', 'FEDCBA', '890123']) {
      expect(pinProblem(p), p).toBe('pin.err.weak.sequence');
    }
    for (const p of ['000000', 'AAAAAAA', 'aaAAaa']) expect(pinProblem(p), p).toBe('pin.err.weak.same');
    for (const p of ['Hq4t8Lw2zP', '08174629', '123123', 'k7Pq2Lm9']) expect(pinProblem(p), p).toBeNull();
  });

  it('shows the weak PIN reason for 123456 and does not call vltd', async () => {
    await setPin('123456');
    expect(fake.calls.filter((c) => c.method === 'SetPIN')).toEqual([]);
    expect(root.querySelector('[role=alert]')?.textContent).toBe(t('pin.err.weak.sequence'));
    expect(root.textContent).not.toContain(t('err.invalid'));
  });

  it('shows the common PIN reason when vltd refuses the PIN with "invalid"', async () => {
    fake.handlers.SetPIN = () => {
      throw fake.goError('invalid');
    };
    await setPin('123123');
    expect(root.querySelector('[role=alert]')?.textContent).toBe(t('pin.err.weak.common'));
  });

  it('has a Turkish text for each reason', () => {
    setLang('tr');
    for (const k of ['pin.err.weak.common', 'pin.err.weak.same', 'pin.err.weak.sequence']) {
      expect(t(k)).toContain('PIN çok zayıf');
    }
  });
});
