// SPDX-License-Identifier: AGPL-3.0-or-later
// Wizard step "Shutdown Policy": the values have units and translated
// words (first-time user usability test u18, confusing point K1).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { policyValueText } from '../src/screens/policy';
import { FIELDS } from '../src/policyform';
import { Wizard } from '../src/screens/wizard';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const SETTINGS = {
  action: 'shutdown',
  'trigger.on_battery_seconds': 300,
  'trigger.runtime_below_minutes': 5,
  'trigger.charge_below_percent': 30,
  'trigger.low_battery_flag': true,
  'trigger.comm_lost_on_battery_seconds': 0,
  countdown_seconds: 60,
  cancel_when_mains_returns: true,
  force_close_applications: false,
  'ups_off.enabled': false,
  'ups_off.delay_minutes': 2,
  'ups_off.restore_minutes': 1,
};

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  fake.handlers.Policy = () => ({ settings: SETTINGS, version: 'abc', active: false, fallback: false });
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

function rows(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const d of root.querySelectorAll('dl.kv > div')) out[d.querySelector('dt')?.textContent ?? ''] = d.querySelector('dd')?.textContent ?? '';
  return out;
}

describe('wizard Shutdown Policy step (K1)', () => {
  it('shows the values with units and words, not raw values', async () => {
    setLang('en');
    await show(<Wizard first={false} startAt="policy" />);
    const r = rows();
    expect(r[t('policy.f.action')]).toBe('Shut down');
    expect(r[t('policy.f.trigger.on_battery_seconds')]).toBe('300 s');
    expect(r[t('policy.f.trigger.runtime_below_minutes')]).toBe('5 min');
    expect(r[t('policy.f.trigger.charge_below_percent')]).toBe('30 %');
    expect(r[t('policy.f.trigger.comm_lost_on_battery_seconds')]).toBe(t('common.off'));
    expect(r[t('policy.f.countdown_seconds')]).toBe('60 s');
    expect(r[t('policy.f.ups_off.delay_minutes')]).toBe('2 min');
    expect(r[t('policy.f.force_close_applications')]).toBe(t('common.off'));
    for (const v of Object.values(r)) expect(['shutdown', '300', '60', '5', '30']).not.toContain(v);
    expect(root.textContent).toContain(t('wizard.policy.later'));
  });

  it('uses the Turkish units and words', async () => {
    setLang('tr');
    await show(<Wizard first={false} startAt="policy" />);
    const r = rows();
    expect(r[t('policy.f.action')]).toBe('Kapat');
    expect(r[t('policy.f.trigger.on_battery_seconds')]).toBe('300 sn');
    expect(r[t('policy.f.countdown_seconds')]).toBe('60 sn');
    expect(r[t('policy.f.trigger.runtime_below_minutes')]).toBe('5 dk');
    expect(t('wizard.policy.later')).toContain('Kapatma politikası');
  });

  it('policyValueText: 0 of a trigger is Off, other values keep the unit', () => {
    setLang('en');
    const f = (k: string) => FIELDS.find((x) => x.key === k)!;
    expect(policyValueText(f('trigger.on_battery_seconds'), 0)).toBe(t('common.off'));
    expect(policyValueText(f('trigger.charge_below_percent'), 30)).toBe('30 %');
    expect(policyValueText(f('countdown_seconds'), 60)).toBe('60 s');
    expect(policyValueText(f('action'), 'hibernate')).toBe(t('policy.action.hibernate'));
    expect(policyValueText(f('countdown_seconds'), undefined)).toBe('—');
  });
});
