// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test finding 11: after an incorrect PIN the Unlock screen
// tells how many incorrect PINs are possible before the block.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Login } from '../src/screens/pin';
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

async function wrongPIN() {
  const e = root.querySelector('#login-pin') as HTMLInputElement;
  e.value = 'Wrong123';
  await act(async () => {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('attempts before the PIN block', () => {
  it('shows the attempts that are left, then the block', async () => {
    let left = 4;
    let block = '';
    fake.handlers.Login = () => {
      throw fake.goError('pin_incorrect');
    };
    fake.handlers.AuthStatus = () => ({ pin_set: true, elevated: false, attempts_left: left, block_until: block || undefined });
    await act(async () => render(<Login />, root));
    expect(root.querySelector('#login-attempts')).toBeNull();
    await wrongPIN();
    expect(root.querySelector('#login-attempts')?.textContent).toBe(t('login.attempts', { n: 4 }));
    left = 1;
    await wrongPIN();
    expect(root.querySelector('#login-attempts')?.textContent).toBe(t('login.attempts.one'));
    left = 0;
    block = new Date(Date.now() + 300_000).toISOString();
    await wrongPIN();
    expect(root.querySelector('#login-attempts')).toBeNull();
    expect(root.textContent).toContain('Too many wrong PINs');
  });

  it('has Turkish texts', () => {
    setLang('tr');
    expect(t('login.attempts', { n: 3 })).toContain('3 kez daha');
    expect(t('login.attempts.one')).toContain('Bir yanlış PIN');
  });
});
