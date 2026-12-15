// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u18, H2: in the PIN step of the wizard, the user typed a
// PIN two times and clicked Next. The wizard went to the next step and the
// PIN was not saved, without a message. Next must save a typed PIN.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { Wizard } from '../src/screens/wizard';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.DevicePorts = () => ({ ports: [] });
  fake.handlers.DeviceStatus = () => ({ state: 'disconnected', since: '' });
  fake.handlers.SetPIN = () => undefined;
  fake.handlers.AuthStatus = () => ({ pin_set: true, elevated: true });
  fake.handlers.Settings = () => ({ settings: [] });
  app.set({
    auth: { pin_set: false, elevated: false },
    conn: { state: 'connected', since: '' },
    status: null,
    policy: null,
    countdown: null,
    events: [],
  });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
  await settle();
}
function byText(text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error('no button ' + text);
  return b;
}
async function type(id: string, v: string) {
  const el = root.querySelector('#' + id) as HTMLInputElement;
  await act(async () => {
    el.value = v;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
}
async function click(el: HTMLElement) {
  await act(async () => {
    el.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  await settle();
}
const setPinCalls = () => fake.calls.filter((c) => c.method === 'SetPIN');

describe('wizard PIN step: Next with a typed PIN (u18 H2)', () => {
  it('portable: Next saves the typed PIN and then goes to the next step', async () => {
    await show(<Wizard first portable />);
    await type('set-pin', '493817');
    await type('set-again', '493817');
    await click(byText(t('wizard.next')));
    expect(setPinCalls().map((c) => c.args)).toEqual([['493817']]);
    expect(root.textContent).toContain(t('wizard.port.intro'));
  });

  it('portable: Next with two different PINs shows the error and stays', async () => {
    await show(<Wizard first portable />);
    await type('set-pin', '493817');
    await type('set-again', '493818');
    await click(byText(t('wizard.next')));
    expect(setPinCalls()).toEqual([]);
    expect(root.querySelector('[role="alert"]')?.textContent).toBe(t('pin.err.mismatch'));
    expect(root.textContent).toContain(t('pin.set.title'));
    expect(root.textContent).not.toContain(t('wizard.port.intro'));
  });

  it('portable: Next with empty PIN fields skips the PIN, as before', async () => {
    await show(<Wizard first portable />);
    await click(byText(t('wizard.next')));
    expect(setPinCalls()).toEqual([]);
    expect(root.textContent).toContain(t('wizard.port.intro'));
  });
});
