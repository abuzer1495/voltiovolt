// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 30: the wizard showed "Battery voltage 2.3 V"
// (one cell of an on-line UPS, without a note) and "Battery charge" twice.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { setLang, t } from '../src/i18n';
import { Values } from '../src/screens/dashboard';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
function st(m: Record<string, number>): StatusPush {
  const units: Record<string, string> = { 'battery.voltage': 'V', 'battery.charge': '%', 'battery.charge_estimate': '%' };
  const mm = Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { value: v, unit: units[k] ?? '' }]));
  return { device: { state: 'connected' }, ups: { comm_lost: false }, measurements: mm } as unknown as StatusPush;
}
async function rows(s: StatusPush): Promise<Record<string, string>> {
  await act(async () => render(<Values s={s} />, root));
  const out: Record<string, string> = {};
  root.querySelectorAll('.value').forEach((d) => {
    const k = d.querySelector('dt')!.textContent!;
    if (k in out) throw new Error('two rows ' + k);
    out[k] = d.querySelector('dd')!.textContent!;
  });
  return out;
}

describe('battery values', () => {
  it('reported charge and estimate: one charge row, the reported value', async () => {
    const r = await rows(st({ 'battery.charge': 87, 'battery.charge_estimate': 80, 'battery.voltage': 27.4 }));
    expect(r[t('dash.battery_charge')]).toBe('87 %');
    expect(r[t('dash.battery_voltage')]).toBe('27.4 V');
  });
  it('estimate only: one charge row with "estimate"', async () => {
    const r = await rows(st({ 'battery.charge_estimate': 80, 'battery.voltage': 2.27 }));
    expect(r[t('dash.battery_charge')]).toBe('80 % (' + t('dash.estimate') + ')');
    expect(r[t('dash.battery_voltage')]).toBe('2.27 V (' + t('dash.per_cell') + ')');
    expect(root.querySelector('.per-cell')?.getAttribute('title')).toBe(t('dash.per_cell.help'));
  });
  it('no charge at all: one row with —', async () => {
    const r = await rows(st({ 'battery.voltage': 13.6 }));
    expect(Object.keys(r).filter((k) => k === t('dash.battery_charge'))).toHaveLength(1);
    expect(root.querySelector('.per-cell')).toBeNull();
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('dash.per_cell')).toBe('hücre başına');
  });
});
