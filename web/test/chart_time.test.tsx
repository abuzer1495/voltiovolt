// SPDX-License-Identifier: AGPL-3.0-or-later
// The chart time axis and legend use the local 24 hour time, the same as
// the tables (first-time user usability test u18, K12).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { axisTime } from '../src/format';
import { setLang, t } from '../src/i18n';
import { History } from '../src/screens/history';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

type Opts = { axes: { values?: unknown }[]; series: { label?: string; value?: (u: unknown, v: number | null) => string }[] };
const created: Opts[] = [];
vi.mock('uplot', () => {
  class Fake {
    series: unknown[];
    constructor(opts: Opts) {
      created.push(opts);
      this.series = opts.series.map((s) => ({ ...s }));
    }
    setData(): void {}
    setSeries(): void {}
    setScale(): void {}
    destroy(): void {}
  }
  return { default: Fake };
});

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  created.length = 0;
  const now = Date.now();
  fake.handlers.Measurements = (name: unknown) => ({
    name: String(name), unit: 'V', step: 'raw',
    rows: [
      { ts: new Date(now - 60000).toISOString(), min: 229, max: 231, mean: 230, count: 1 },
      { ts: new Date(now).toISOString(), min: 229, max: 231, mean: 230, count: 1 },
    ],
  });
  fake.handlers.Settings = () => ({ settings: [] });
  fake.handlers.SetSetting = () => undefined;
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLang('en');
});

describe('chart time (K12)', () => {
  it('axisTime uses a 24 hour clock and the day for long ranges', () => {
    const d = new Date(2026, 11, 14, 13, 5, 9);
    const s = d.getTime() / 1000;
    for (const l of ['en', 'tr'] as const) {
      setLang(l);
      expect(axisTime(s, 600)).toBe('13:05');
      expect(axisTime(s, 10)).toBe('13:05:09');
      expect(axisTime(s, 600)).not.toMatch(/am|pm/i);
    }
    setLang('tr');
    expect(axisTime(s, 86400)).toBe('14.12');
    setLang('en');
    expect(axisTime(s, 86400)).toBe('14/12');
    expect(axisTime(new Date(2026, 11, 14, 0, 53).getTime() / 1000, 300)).toBe('00:53');
  });

  it('the chart has the time axis function and a translated legend label', async () => {
    setLang('tr');
    await act(async () => render(<History />, root));
    for (let i = 0; i < 8; i++) await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(created.length).toBeGreaterThan(0);
    const o = created[0];
    expect(typeof o.axes[0].values).toBe('function');
    expect(o.series[0].label).toBe(t('event.time'));
    expect(o.series[0].label).not.toBe('Time');
    const v = o.series[0].value!(null, new Date(2026, 11, 14, 0, 53, 0).getTime() / 1000);
    expect(v).toContain('00:53');
    expect(o.series[0].value!(null, null)).toBe('—');
  });
});
