// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel that opens under its button scrolls into view (first-time user
// usability test u18, K15).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { Policy } from '../src/screens/policy';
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

const POL = {
  settings: { action: 'shutdown', 'trigger.on_battery_seconds': 300, 'trigger.runtime_below_minutes': 5, 'trigger.charge_below_percent': 30,
    'trigger.low_battery_flag': true, 'trigger.comm_lost_on_battery_seconds': 180, countdown_seconds: 60, cancel_when_mains_returns: true,
    force_close_applications: true, 'ups_off.enabled': false, 'ups_off.delay_minutes': 2, 'ups_off.restore_minutes': 1 },
  version: 'abc', active: false, fallback: false,
};

let root: HTMLElement;
let scrolled: Element[] = [];
const orig = (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
beforeEach(() => {
  fake.reset();
  setLang('en');
  scrolled = [];
  (HTMLElement.prototype as unknown as { scrollIntoView: (o?: unknown) => void }).scrollIntoView = function (this: Element) { scrolled.push(this); };
  fake.handlers.Measurements = (name: unknown) => ({ name: String(name), unit: 'V', step: 'raw', rows: [] });
  fake.handlers.Settings = () => ({ settings: [] });
  fake.handlers.Policy = () => POL;
  fake.handlers.ShutdownStatus = () => ({ active: false, remaining_seconds: 0, cancelable: true, requested: false });
  app.set({ auth: { pin_set: false, elevated: true } as never, conn: { state: 'connected', since: '' }, status: null, policy: POL as never, countdown: null, events: [] });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView = orig;
});

async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function click(text: string) {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text) as HTMLButtonElement;
  await act(async () => { b.click(); await new Promise((r) => setTimeout(r, 0)); });
}

describe('opened panels scroll into view (K15)', () => {
  it('Simple mode: Settings', async () => {
    await show(<Simple />);
    expect(scrolled.length).toBe(0);
    await click(t('simple.settings'));
    expect(scrolled.some((e) => e.classList.contains('simple-settings'))).toBe(true);
  });

  it('Shutdown Policy: Edit', async () => {
    await show(<Policy />);
    await click(t('policy.edit'));
    expect(scrolled.some((e) => e.getAttribute('aria-labelledby') === 'edit-title')).toBe(true);
  });
});
