// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 12: the PIN change did not ask for the
// current PIN.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { SetPin } from '../src/screens/pin';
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
async function typeIn(sel: string, v: string) {
  const e = root.querySelector(sel) as HTMLInputElement;
  await act(async () => {
    e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function submit() {
  await act(async () => {
    root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await new Promise((r) => setTimeout(r, 0));
  });
}
const alert = () => root.querySelector('[role=alert]')?.textContent;

describe('PIN change needs the current PIN', () => {
  it('the change form has the field "Current PIN"; the first PIN form has not', async () => {
    await act(async () => render(<SetPin change />, root));
    expect(root.querySelector('#chg-current')).not.toBeNull();
    expect(root.textContent).toContain(t('pin.current'));
    await act(async () => render(<SetPin nested />, root));
    expect(root.querySelector('#set-current')).toBeNull();
  });
  it('without the current PIN: a message, nothing is sent', async () => {
    await act(async () => render(<SetPin change />, root));
    await typeIn('#chg-pin', 'Wq5r8Tz2Lp');
    await typeIn('#chg-again', 'Wq5r8Tz2Lp');
    await submit();
    expect(alert()).toBe(t('pin.err.current'));
    expect(fake.calls.some((c) => c.method === 'ChangePIN' || c.method === 'SetPIN')).toBe(false);
  });
  it('sends the current and the new PIN; an incorrect current PIN has its own message', async () => {
    fake.handlers.ChangePIN = () => { throw fake.goError('pin_incorrect'); };
    await act(async () => render(<SetPin change />, root));
    await typeIn('#chg-current', 'x9x9x9x9');
    await typeIn('#chg-pin', 'Wq5r8Tz2Lp');
    await typeIn('#chg-again', 'Wq5r8Tz2Lp');
    await submit();
    expect(fake.calls).toContainEqual({ method: 'ChangePIN', args: ['x9x9x9x9', 'Wq5r8Tz2Lp'] });
    expect(alert()).toBe(t('pin.err.current.incorrect'));
  });
  it('the first PIN still uses SetPIN', async () => {
    fake.handlers.SetPIN = () => undefined;
    await act(async () => render(<SetPin nested />, root));
    await typeIn('#set-pin', 'Wq5r8Tz2Lp');
    await typeIn('#set-again', 'Wq5r8Tz2Lp');
    await submit();
    expect(fake.calls).toContainEqual({ method: 'SetPIN', args: ['Wq5r8Tz2Lp'] });
  });
  it('Turkish texts', () => {
    setLang('tr');
    expect(t('pin.current')).toBe('Mevcut PIN');
    expect(t('pin.err.current.incorrect')).toBe('Mevcut PIN doğru değil.');
  });
});
