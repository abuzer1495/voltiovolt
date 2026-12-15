// SPDX-License-Identifier: AGPL-3.0-or-later
// The Simple status card tells what to do for an overload, a high
// temperature and a UPS fault (first-time user usability test u18, K5).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { setLang, t } from '../src/i18n';
import { Simple, health, healthAdvice } from '../src/screens/simple';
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

function st(active: string[], m: Record<string, number> = {}): StatusPush {
  const measurements: StatusPush['measurements'] = {};
  for (const [k, v] of Object.entries({ 'load.percent': 30, 'ups.temperature': 30, ...m })) measurements[k] = { name: k, unit: '', value: v, source: 'q1' };
  return {
    ts: '2026-12-14T10:00:00Z',
    device: { state: 'connected' },
    ups: { on_battery: false, low_battery: false, comm_lost: false, active },
    measurements,
    countdown: { active: false, remaining_seconds: 0, cancelable: true, requested: false },
    policy_active: false,
  } as StatusPush;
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

describe('health advice (K5)', () => {
  it('overload and over temperature have their advice, without repeats', () => {
    expect(healthAdvice(health(st(['OVERLOAD'], { 'load.percent': 110 }), null).reasons)).toEqual(['health.advice.overload']);
    expect(healthAdvice(health(st(['OVER_TEMPERATURE'], { 'ups.temperature': 55 }), null).reasons)).toEqual(['health.advice.temp']);
    expect(healthAdvice(health(st([], { 'ups.temperature': 47, 'load.percent': 95 }), null).reasons)).toEqual(['health.advice.load_high', 'health.advice.temp']);
    expect(healthAdvice(health(st(['UPS_FAULT']), null).reasons)).toEqual(['health.advice.fault']);
    expect(healthAdvice(health(st([]), null).reasons)).toEqual([]);
  });

  it('the Simple card shows "What to do" for an overload (EN and TR)', async () => {
    app.set({ auth: { pin_set: false, elevated: true } as never, status: st(['OVERLOAD'], { 'load.percent': 110 }), policy: null, countdown: null, events: [] });
    await show(<Simple />);
    const card = root.querySelector('.status-card')!;
    expect(card.querySelector('.status-advice')?.textContent).toBe(t('health.advice.title') + ' ' + t('health.advice.overload'));
    expect(t('health.advice.overload')).toContain('printer');
    setLang('tr');
    await show(<Simple />);
    expect(root.querySelector('.status-advice')?.textContent).toContain('Ne yapmalı:');
    expect(root.querySelector('.status-advice')?.textContent).toContain('yazıcı');
  });

  it('a good state has no advice', async () => {
    app.set({ auth: { pin_set: false, elevated: true } as never, status: st([]), policy: null, countdown: null, events: [] });
    await show(<Simple />);
    expect(root.querySelector('.status-advice')).toBeNull();
  });
});
