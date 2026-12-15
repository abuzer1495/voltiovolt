// SPDX-License-Identifier: AGPL-3.0-or-later
// Simple mode has buttons to the automatic shutdown and the notifications
// settings of Expert mode (first-time user usability test u18, K4).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { setLang, t } from '../src/i18n';
import { ui } from '../src/mode';
import { Simple } from '../src/screens/simple';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));
vi.mock('uplot', () => ({
  default: class {
    series: unknown[] = [];
    setData(): void {}
    setSeries(): void {}
    setScale(): void {}
    destroy(): void {}
  },
}));

function st(policyActive: boolean): StatusPush {
  return {
    ts: '2026-12-14T10:00:00Z',
    device: { state: 'connected' },
    ups: { on_battery: false, low_battery: false, comm_lost: false, active: [] },
    measurements: {},
    countdown: { active: false, remaining_seconds: 0, cancelable: true, requested: false },
    policy_active: policyActive,
  } as StatusPush;
}

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  localStorage.clear();
  location.hash = '';
  ui.set({ mode: 'simple', loaded: true });
  fake.handlers.SetSetting = () => undefined;
  fake.handlers.Measurements = (name: unknown) => ({ name: String(name), unit: 'V', step: 'raw', rows: [] });
  fake.handlers.Settings = () => ({ settings: [] });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  location.hash = '';
});

async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
function buttons(text: string): HTMLButtonElement[] {
  return [...root.querySelectorAll('button')].filter((x) => x.textContent?.trim() === text);
}
async function click(el: HTMLElement) {
  await act(async () => {
    el.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('Simple mode links to the Expert settings (K4)', () => {
  it('automatic shutdown off: the card has "Set up automatic shutdown", it opens the Shutdown Policy screen', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, status: st(false), policy: null, countdown: null, events: [] });
    await show(<Simple />);
    const b = buttons(t('simple.auto.setup'));
    expect(b.length).toBe(1);
    await click(b[0]);
    expect(ui.get().mode).toBe('expert');
    expect(location.hash).toBe('#policy');
    // Only the mode changes: no policy call (no activation).
    expect(fake.calls.some((c) => /Policy|Activate/.test(c.method))).toBe(false);
  });

  it('the settings panel has the buttons to the policy and the notifications', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, status: st(true), policy: null, countdown: null, events: [] });
    await show(<Simple />);
    expect(buttons(t('simple.auto.setup')).length).toBe(0);
    await click(buttons(t('simple.settings'))[0]);
    expect(root.textContent).toContain(t('simple.expert.note'));
    expect(buttons(t('simple.auto.change')).length).toBe(1);
    await click(buttons(t('simple.notify.setup'))[0]);
    expect(ui.get().mode).toBe('expert');
    expect(location.hash).toBe('#notifications');
  });

  it('while locked, the mode does not change and the user sees why', async () => {
    app.set({ auth: { pin_set: true, elevated: false } as never, status: st(false), policy: null, countdown: null, events: [] });
    await show(<Simple />);
    await click(buttons(t('simple.auto.setup'))[0]);
    expect(ui.get().mode).toBe('simple');
    expect(location.hash).toBe('');
    expect(root.textContent).toContain(t('locked.need'));
  });

  it('Turkish texts', () => {
    setLang('tr');
    expect(t('simple.auto.setup')).toBe('Otomatik kapatmayı ayarla');
    expect(t('simple.notify.setup')).toBe('Bildirimleri ayarla');
    setLang('en');
  });
});
