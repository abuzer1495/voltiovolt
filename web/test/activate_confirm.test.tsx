// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 9: the Activate confirmation did not tell the
// delay values, and the native dialog had Yes, No and Cancel.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PolicyInfo } from '../src/api';
import { Confirm } from '../src/components';
import { setLang, t } from '../src/i18n';
import { native } from '../src/native';
import { FIELDS } from '../src/policyform';
import { activateText, Policy } from '../src/screens/policy';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const settings = { ...Object.fromEntries(FIELDS.map((f) => [f.key, f.def])), 'trigger.on_battery_seconds': 30, 'trigger.runtime_below_minutes': 0, countdown_seconds: 10 } as unknown as PolicyInfo['settings'];
const V1 = 'v1abcdef0123456789';
const pol: PolicyInfo = {
  settings, version: V1, active: false, fallback: false,
  last_simulation: { id: 1, time: '2026-11-10T10:00:00Z', version: V1, passed: true, result: { version: V1, passed: true, time: '', scenarios: [] } },
};

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  native.set({ os: '', dialogs: false, menu: false, accent: '' });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  native.set({ os: '', dialogs: false, menu: false, accent: '' });
});

describe('Activate confirmation', () => {
  it('the text has the delay values of the saved policy', () => {
    const s = activateText(pol);
    expect(s).toContain(t('policy.activate.confirm'));
    expect(s).toContain(t('policy.f.trigger.on_battery_seconds') + ': 30 ' + t('unit.s'));
    expect(s).toContain(t('policy.f.countdown_seconds') + ': 10 ' + t('unit.s'));
    expect(s).toContain(t('policy.f.trigger.runtime_below_minutes') + ': ' + t('common.off'));
    expect(s).toContain(t('policy.f.action') + ': ' + t('policy.action.shutdown'));
    expect(s.split('\n').length).toBeGreaterThan(5);
  });
  it('the inline dialog on the Policy screen shows the values and two buttons', async () => {
    fake.handlers.Policy = () => pol;
    fake.handlers.ShutdownStatus = () => ({ active: false });
    app.set({ auth: { pin_set: true, elevated: true } as never, policy: pol });
    await act(async () => render(<Policy />, root));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === t('policy.activate'))!;
    await act(async () => { b.click(); });
    const dlg = root.querySelector('.confirm')!;
    expect(dlg.textContent).toContain(': 30 ' + t('unit.s'));
    expect(dlg.querySelectorAll('button').length).toBe(2);
  });
  it('the native dialog gets two buttons: the action and Cancel', async () => {
    setLang('tr');
    native.set({ os: 'linux', dialogs: true, menu: false, accent: '' });
    fake.handlers.ConfirmNative = () => 'yes';
    const ok = vi.fn();
    await act(async () => render(<Confirm text="x" confirmLabel={t('policy.activate')} onConfirm={ok} onCancel={() => undefined} />, root));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const c = fake.calls.find((x) => x.method === 'ConfirmNative')!;
    expect(c.args[0]).toEqual({ title: t('policy.activate'), text: 'x', yes: t('policy.activate'), no: '', cancel: t('common.cancel') });
    expect(ok).toHaveBeenCalled();
  });
});
