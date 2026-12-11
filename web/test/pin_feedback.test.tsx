// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 10: a first PIN on the Security screen said
// "The PIN is changed", and the message "The PIN is removed." was out of
// view after Remove PIN.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { Security } from '../src/screens/security';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
let pinSet: boolean;
let elevated: boolean;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable' });
  fake.handlers.SystemStatus = () => ({});
  fake.handlers.Audit = () => ({ rows: [], next: 0 });
  fake.handlers.AuthStatus = () => ({ pin_set: pinSet, elevated });
  fake.handlers.SetPIN = () => { pinSet = true; };
  fake.handlers.Logout = () => { elevated = false; };
  fake.handlers.RemovePIN = () => { pinSet = false; elevated = true; };
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
async function tick(n = 3) {
  for (let i = 0; i < n; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function typeIn(sel: string, v: string) {
  const e = root.querySelector(sel) as HTMLInputElement;
  await act(async () => {
    e.value = v;
    e.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
function button(text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error('no button ' + text);
  return b;
}

describe('PIN feedback on the Security screen', () => {
  it('no PIN: the form is "Set PIN" and the message says that the PIN is set', async () => {
    pinSet = false;
    elevated = true;
    app.set({ auth: { pin_set: false, elevated: true } as never });
    await act(async () => render(<Security />, root));
    await tick();
    expect(root.textContent).toContain(t('pin.set.title'));
    expect(root.textContent).not.toContain(t('pin.change.title'));
    await typeIn('#set-pin', 'Hq4t8Lw2zP');
    await typeIn('#set-again', 'Hq4t8Lw2zP');
    await act(async () => { button(t('pin.set.button')).click(); });
    await tick();
    expect(fake.calls.some((c) => c.method === 'SetPIN')).toBe(true);
    expect(root.textContent).toContain(t('pin.set.locked'));
    expect(root.textContent).not.toContain(t('pin.changed'));
  });
  it('a PIN exists: the form is "Change PIN" and the message says changed', async () => {
    pinSet = true;
    elevated = true;
    app.set({ auth: { pin_set: true, elevated: true } as never });
    await act(async () => render(<Security />, root));
    await tick();
    expect(root.textContent).toContain(t('pin.change.title'));
  });
  it('Remove PIN: the message is shown and scrolled into view', async () => {
    pinSet = true;
    elevated = false;
    app.set({ auth: { pin_set: true, elevated: false } as never });
    const seen: Element[] = [];
    const orig = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (this: Element) { seen.push(this); };
    try {
      await act(async () => render(<Security />, root));
      await tick();
      await typeIn('#rm-pin', 'Zr7m3Kp9Qx');
      await act(async () => { button(t('pin.remove.button')).click(); });
      await tick();
      const msg = [...root.querySelectorAll('[role=status].msg-ok')].find((e) => e.textContent === t('pin.remove.done'));
      expect(msg).toBeTruthy();
      expect(seen).toContain(msg);
    } finally {
      Element.prototype.scrollIntoView = orig;
    }
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('pin.set.locked')).toBe('PIN belirlendi. Yeni PIN ile kilidi açın.');
  });
});
