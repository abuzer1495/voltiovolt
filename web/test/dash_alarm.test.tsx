// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test finding 16: the Expert dashboard shows an alarm banner
// for an overload or a high temperature on mains power.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StatusPush } from '../src/api';
import { AlarmBanner } from '../src/screens/dashboard';
import { setLang, t } from '../src/i18n';

let root: HTMLElement;
beforeEach(() => {
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

function status(active: string[], load = 40, temp = 30, onBattery = false): StatusPush {
  const p = (value: number) => ({ value, unit: '', ts: '2026-12-09T10:00:00Z' }) as never;
  return {
    ts: '2026-12-09T10:00:00Z',
    device: { state: 'connected' },
    ups: { on_battery: onBattery, low_battery: false, comm_lost: false, active },
    measurements: { 'load.percent': p(load), 'ups.temperature': p(temp) },
    countdown: { active: false } as never,
    policy_active: false,
  };
}

async function show(s: StatusPush | null) {
  await act(async () => render(<AlarmBanner s={s} />, root));
}

describe('dashboard alarm banner', () => {
  it('shows nothing on mains power without a condition', async () => {
    await show(status([]));
    expect(root.querySelector('#dash-alarm')).toBeNull();
    await show(null);
    expect(root.querySelector('#dash-alarm')).toBeNull();
  });

  it('shows a red banner for 110 % load and 55 °C', async () => {
    await show(status(['OVERLOAD', 'OVER_TEMPERATURE'], 110, 55));
    const b = root.querySelector('#dash-alarm')!;
    expect(b.className).toContain('banner-crit');
    expect(b.getAttribute('role')).toBe('alert');
    expect(b.textContent).toContain(t('health.overload', { n: '110' }));
    expect(b.textContent).toContain(t('health.over_temp', { n: '55' }));
  });

  it('shows a yellow banner for a high load', async () => {
    await show(status([], 95));
    const b = root.querySelector('#dash-alarm')!;
    expect(b.className).toContain('banner-warn');
    expect(b.textContent).toContain(t('health.load_high', { n: '95' }));
  });

  it('does not repeat "on battery", which the mode line shows', async () => {
    await show(status(['ON_BATTERY'], 40, 30, true));
    expect(root.querySelector('#dash-alarm')).toBeNull();
  });

  it('shows battery low on battery', async () => {
    await show(status(['ON_BATTERY', 'LOW_BATTERY'], 40, 30, true));
    expect(root.querySelector('#dash-alarm')?.textContent).toContain(t('health.low_battery'));
  });
});
