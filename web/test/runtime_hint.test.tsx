// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 28: Runtime showed "—" without a hint.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { setLang, t } from '../src/i18n';
import { runtimeMissing, Values } from '../src/screens/dashboard';
import { Simple } from '../src/screens/simple';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  fake.handlers.Settings = () => ({ settings: [] });
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
function st(runtime: boolean, extra: Partial<{ comm_lost: boolean; state: string }> = {}): StatusPush {
  const m: Record<string, { value: number; unit: string }> = { 'battery.charge': { value: 90, unit: '%' } };
  if (runtime) m['battery.runtime'] = { value: 20, unit: 'min' };
  return { device: { state: extra.state ?? 'connected' }, ups: { comm_lost: !!extra.comm_lost }, measurements: m } as unknown as StatusPush;
}

describe('runtime hint', () => {
  it('only when connected with values but no runtime', () => {
    expect(runtimeMissing(st(false))).toBe(true);
    expect(runtimeMissing(st(true))).toBe(false);
    expect(runtimeMissing(st(false, { comm_lost: true }))).toBe(false);
    expect(runtimeMissing(st(false, { state: 'detecting' }))).toBe(false);
    expect(runtimeMissing(null)).toBe(false);
  });
  it('Dashboard values: text and tooltip', async () => {
    await act(async () => render(<Values s={st(false)} />, root));
    const hint = root.querySelector('.runtime-none');
    expect(hint?.textContent).toContain(t('dash.runtime.none'));
    expect(hint?.parentElement?.getAttribute('title')).toBe(t('dash.runtime.none'));
    await act(async () => render(<Values s={st(true)} />, root));
    expect(root.querySelector('.runtime-none')).toBeNull();
  });
  it('Simple tile: hint', async () => {
    app.set({ status: st(false) } as never);
    await act(async () => render(<Simple />, root));
    expect(root.querySelector('.tile-hint')?.textContent).toBe(t('dash.runtime.none'));
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('dash.runtime.none')).toBe('UPS kalan süreyi bildirmiyor.');
  });
});
