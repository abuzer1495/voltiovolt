// SPDX-License-Identifier: AGPL-3.0-or-later
// Wizard step "Shutdown Policy": the Simulation result is a sentence with
// the scenarios, not one word (first-time user usability test u18, K2).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { Wizard } from '../src/screens/wizard';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const SCEN = [
  { name: 'power_fail_short', pass: true, outcome: 'none', expected: 'none', steps: [] },
  { name: 'power_fail_long', pass: true, outcome: 'shutdown_request', expected: 'shutdown_request', steps: [] },
  { name: 'low_battery', pass: false, outcome: 'none', expected: 'shutdown_request', steps: [] },
];

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  fake.handlers.Policy = () => ({ settings: { action: 'shutdown', countdown_seconds: 60 }, version: 'abc', active: false, fallback: false });
  fake.handlers.AuthStatus = () => ({ pin_set: true, elevated: true });
  app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' }, status: null, policy: null, countdown: null, events: [] });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLang('en');
});

async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function simulate() {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === t('policy.simulate'))!;
  await act(async () => {
    b.click();
    await new Promise((r) => setTimeout(r, 0));
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('wizard Simulation result (K2)', () => {
  it('a passed Simulation tells what it did and that nothing shut down', async () => {
    setLang('en');
    fake.handlers.Simulate = () => ({ version: 'abc', passed: true, time: '2026-12-14T10:00:00Z', scenarios: SCEN.slice(0, 2) });
    await show(<Wizard first={false} startAt="policy" />);
    await simulate();
    const st = root.querySelector('.wizard-sim')!;
    expect(st.textContent).toContain(t('wizard.sim.passed', { passed: 2, n: 2 }));
    expect(t('wizard.sim.passed', { passed: 2, n: 2 })).toContain('Nothing was shut down');
    expect(st.textContent).toContain(t('wizard.sim.row', { name: t('sim.s.power_fail_short'), result: t('sim.passed') }));
    expect(st.textContent).toContain(t('wizard.sim.row', { name: t('sim.s.power_fail_long'), result: t('sim.passed') }));
    expect(st.textContent?.trim()).not.toBe('passed');
  });

  it('a failed Simulation names the failed scenario (Turkish)', async () => {
    setLang('tr');
    fake.handlers.Simulate = () => ({ version: 'abc', passed: false, time: '2026-12-14T10:00:00Z', scenarios: SCEN });
    await show(<Wizard first={false} startAt="policy" />);
    await simulate();
    const st = root.querySelector('.wizard-sim')!;
    expect(st.getAttribute('role')).toBe('alert');
    expect(st.textContent).toContain(t('wizard.sim.failed', { passed: 2, n: 3 }));
    expect(t('wizard.sim.failed', { passed: 2, n: 3 })).toContain('Kapatma politikası');
    expect(st.textContent).toContain(t('wizard.sim.row', { name: 'Düşük akü', result: t('sim.failed') }));
  });
});
