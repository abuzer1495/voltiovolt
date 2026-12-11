// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test finding 5: the Simulation steps show plain names, not
// raw codes, and the screen tells that there are 4 scenarios.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { SimResult } from '../src/api';
import { SimView, stepDetail } from '../src/screens/policy';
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

const RAW = /ON_BATTERY|COMM_LOST|on_battery_seconds|charge_below_percent|low_battery_flag/;

function result(): SimResult {
  const sc = (name: string, steps: { kind: string; detail: string }[]) => ({
    name, pass: true, outcome: 'shutdown_request', expected: 'shutdown_request', at: 40,
    steps: steps.map((s, i) => ({ t: i * 10, time: '', ...s })),
  });
  return {
    version: '6aef9dd07ce2aaaa', passed: true, time: '2026-12-09T10:00:00Z',
    os_shutdown: { pass: true } as never,
    scenarios: [
      sc('power_fail_long', [{ kind: 'event', detail: 'ON_BATTERY' }, { kind: 'trigger', detail: 'on_battery_seconds' },
        { kind: 'countdown_start', detail: 'on_battery_seconds' }, { kind: 'shutdown_request', detail: 'shutdown' }]),
      sc('power_fail_short', [{ kind: 'event', detail: 'ONLINE' }, { kind: 'cancel', detail: 'simulation' }]),
      sc('low_battery', [{ kind: 'trigger', detail: 'charge_below_percent' }, { kind: 'cancel_refused', detail: 'LOW_BATTERY active' }]),
      sc('comm_lost_on_battery', [{ kind: 'event', detail: 'COMM_LOST' }, { kind: 'trigger', detail: 'low_battery_flag' }]),
    ] as never,
  };
}

describe('Simulation labels', () => {
  it('gives plain names for the step codes', () => {
    expect(stepDetail('event', 'ON_BATTERY')).toBe(t('plain.ON_BATTERY'));
    expect(stepDetail('trigger', 'on_battery_seconds')).toBe(t('trigger.on_battery_seconds'));
    expect(stepDetail('shutdown_request', 'hibernate')).toBe(t('sim.action.hibernate'));
    expect(stepDetail('shutdown_failed', 'exit status 1')).toBe('exit status 1');
  });

  for (const lang of ['en', 'tr'] as const) {
    it('shows no raw code in the result (' + lang + ')', async () => {
      setLang(lang);
      await act(async () => render(<SimView r={result()} />, root));
      const steps = [...root.querySelectorAll('ol.steps li')].map((li) => li.textContent ?? '').join('\n');
      expect(steps).not.toMatch(RAW);
      expect(root.querySelector('#sim-count')?.textContent).toBe(t('sim.count', { passed: 4, n: 4 }));
      expect(root.querySelector('#sc-os-shutdown')?.textContent).toContain(t('sim.check'));
    });
  }
});
