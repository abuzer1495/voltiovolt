// SPDX-License-Identifier: AGPL-3.0-or-later
// The Simple card tells that the mains power is back and how long the
// failure was, and a low or high mains voltage is not "Everything is
// fine" (first-time user usability test u18, K19).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush, VltEvent } from '../src/api';
import { setLang, t } from '../src/i18n';
import { MAINS_BACK_MS, Simple, durationText, health, mainsBack } from '../src/screens/simple';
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

function st(vin: number, vout: number, over: Partial<StatusPush['ups']> = {}): StatusPush {
  const measurements: StatusPush['measurements'] = {};
  for (const [k, v] of Object.entries({ 'input.voltage': vin, 'output.voltage': vout, 'load.percent': 30, 'battery.charge': 100 })) measurements[k] = { name: k, unit: k.includes('voltage') ? 'V' : '%', value: v, source: 'q1' };
  return {
    ts: new Date().toISOString(),
    device: { state: 'connected' },
    ups: { on_battery: false, low_battery: false, comm_lost: false, active: [], ...over },
    measurements,
    countdown: { active: false, remaining_seconds: 0, cancelable: true, requested: false },
    policy_active: false,
  } as StatusPush;
}
function ev(type: string, msAgo: number, active?: boolean): VltEvent {
  return { id: msAgo, ts: new Date(Date.now() - msAgo).toISOString(), type, severity: type === 'ONLINE' ? 'INFO' : 'WARNING', data: active === undefined ? {} : { active } } as unknown as VltEvent;
}

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.Measurements = (name: unknown) => ({ name: String(name), unit: 'V', step: 'raw', rows: [] });
  fake.handlers.Settings = () => ({ settings: [] });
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

describe('mains voltage (K19)', () => {
  it('a low or high input voltage on mains power is Attention, not Good', () => {
    expect(health(st(230, 220), null).level).toBe('good');
    const low = health(st(180, 220), null);
    expect(low.level).toBe('attention');
    expect(low.reasons[0]).toEqual({ key: 'health.input_low', vars: { n: '180' } });
    expect(health(st(265, 220), null).reasons[0].key).toBe('health.input_high');
    // 120 V country: the output voltage is the reference.
    expect(health(st(118, 120), null).level).toBe('good');
    // AVR active: the AVR reason tells it already.
    expect(health(st(180, 220, { active: ['AVR_ACTIVE'] }), null).reasons.map((r) => r.key)).toEqual(['health.avr']);
    // On battery the input voltage is 0: no input reason.
    expect(health(st(0, 220, { on_battery: true, active: ['ON_BATTERY'] }), null).reasons.map((r) => r.key)).toEqual(['health.on_battery']);
  });
});

describe('mains power back (K19)', () => {
  it('mainsBack gives the time and the length of the last failure', () => {
    const list = [ev('ONLINE', 60_000), ev('ON_BATTERY', 70_000, true)];
    const r = mainsBack(list, false, Date.now());
    expect(r?.seconds).toBe(10);
    expect(mainsBack(list, true, Date.now())).toBeNull();
    expect(mainsBack(list, false, Date.now() + MAINS_BACK_MS)).toBeNull();
    // A failure that runs now (ON_BATTERY after ONLINE): no text.
    expect(mainsBack([ev('ON_BATTERY', 1000, true), ...list], false, Date.now())).toBeNull();
    expect(mainsBack([], false, Date.now())).toBeNull();
  });

  it('durationText', () => {
    expect(durationText(10)).toBe('10 s');
    expect(durationText(180)).toBe('3 minutes');
    setLang('tr');
    expect(durationText(10)).toBe('10 sn');
    setLang('en');
  });

  it('the Simple card shows the mains back note (TR)', async () => {
    setLang('tr');
    app.set({ auth: { pin_set: false, elevated: true } as never, status: st(230, 220), policy: null, countdown: null, events: [ev('ONLINE', 60_000), ev('ON_BATTERY', 70_000, true)] });
    await show(<Simple />);
    const note = root.querySelector('.status-card .status-note')!;
    expect(note.textContent).toContain('Elektrik geri geldi');
    expect(note.textContent).toContain('10 sn');
    expect(root.querySelector('.status-card')?.getAttribute('data-health')).toBe('good');
  });

  it('no note without a recent failure', async () => {
    app.set({ auth: { pin_set: false, elevated: true } as never, status: st(230, 220), policy: null, countdown: null, events: [] });
    await show(<Simple />);
    expect(root.querySelector('.status-note')).toBeNull();
    expect(t('health.mains_back', { time: 'x', duration: 'y' })).toContain('lasted y');
  });
});
