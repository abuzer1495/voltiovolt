// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 4: the line "Last Simulation: passed" stayed
// after a save or an edit and did not tell that it is for old values.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PolicyInfo } from '../src/api';
import { setLang, t } from '../src/i18n';
import { FIELDS } from '../src/policyform';
import { Policy, simStale } from '../src/screens/policy';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const settings = Object.fromEntries(FIELDS.map((f) => [f.key, f.def])) as unknown as PolicyInfo['settings'];
const V1 = 'v1abcdef0123456789';
const pol = (o: Partial<PolicyInfo> = {}): PolicyInfo => ({ settings, version: V1, active: false, fallback: false, last_simulation: null, ...o });
const passed = (version: string) => ({ id: 1, time: '2026-11-10T10:00:00Z', version, passed: true, result: { version, passed: true, time: '', scenarios: [] } });

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.ShutdownStatus = () => ({ active: false });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
async function tick() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function screen(p: PolicyInfo) {
  fake.handlers.Policy = () => p;
  app.set({ auth: { pin_set: true, elevated: true } as never, policy: p });
  await act(async () => render(<Policy />, root));
  await tick();
}
function byText(text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error('no button ' + text);
  return b;
}
const line = () => root.querySelector('p[data-stale]');

describe('stale last Simulation line', () => {
  it('simStale', () => {
    expect(simStale(null, false)).toBe(false);
    expect(simStale(pol(), true)).toBe(false); // no Simulation: nothing to mark
    expect(simStale(pol({ last_simulation: passed(V1) }), false)).toBe(false);
    expect(simStale(pol({ last_simulation: passed(V1) }), true)).toBe(true);
    expect(simStale(pol({ last_simulation: passed('v0old') }), false)).toBe(true);
  });
  it('current version: no mark', async () => {
    await screen(pol({ last_simulation: passed(V1) }));
    expect(line()).toBeNull();
    expect(root.textContent).not.toContain(t('policy.lastsim.stale'));
  });
  it('after a save (new version): the line is marked as old', async () => {
    await screen(pol({ version: 'v2bbbbbbbbbbbbbbbb', last_simulation: passed(V1) }));
    expect(line()).not.toBeNull();
    expect(root.textContent).toContain(t('policy.lastsim.stale'));
  });
  it('an unsaved edit marks the line', async () => {
    await screen(pol({ last_simulation: passed(V1) }));
    await act(async () => { byText(t('policy.edit')).click(); });
    const e = root.querySelector('#pf-countdown_seconds') as HTMLInputElement;
    await act(async () => {
      e.value = '120';
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(root.textContent).toContain(t('policy.lastsim.stale'));
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('policy.lastsim.stale')).toContain('Simülasyonu');
  });
});
