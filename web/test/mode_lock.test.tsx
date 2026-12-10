// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 13: while the GUI was locked, the interface
// mode (Simple/Expert) could be changed.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { modeLocked, setMode, ui } from '../src/mode';
import { ModeChoice } from '../src/screens/simple';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  ui.set({ mode: 'expert', loaded: true });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

describe('the lock protects the interface mode', () => {
  it('locked: setMode does nothing and sends nothing', async () => {
    app.set({ auth: { pin_set: true, elevated: false } as never });
    expect(modeLocked()).toBe(true);
    expect(await setMode('simple')).toBe(false);
    expect(ui.get().mode).toBe('expert');
    expect(fake.calls.some((c) => c.method === 'SetSetting')).toBe(false);
  });
  it('unlocked or no PIN: the mode changes', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never });
    expect(await setMode('simple')).toBe(true);
    expect(ui.get().mode).toBe('simple');
    app.set({ auth: { pin_set: false, elevated: false } as never });
    expect(modeLocked()).toBe(false);
  });
  it('the demo navigation can force the mode', async () => {
    app.set({ auth: { pin_set: true, elevated: false } as never });
    expect(await setMode('simple', true)).toBe(true);
    expect(ui.get().mode).toBe('simple');
  });
  it('ModeChoice is disabled while locked and tells why', async () => {
    app.set({ auth: { pin_set: true, elevated: false } as never });
    await act(async () => render(<ModeChoice />, root));
    const radios = [...root.querySelectorAll('input[type=radio]')] as HTMLInputElement[];
    expect(radios.length).toBe(2);
    expect(radios.every((r) => r.disabled)).toBe(true);
    expect(root.textContent).toContain(t('locked.need'));
    await act(async () => app.set({ auth: { pin_set: true, elevated: true } as never }));
    expect(([...root.querySelectorAll('input[type=radio]')] as HTMLInputElement[]).every((r) => !r.disabled)).toBe(true);
  });
});
