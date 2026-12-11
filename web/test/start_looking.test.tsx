// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 17: the first seconds after the start showed
// "? No data" instead of a "looking for the UPS" state.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { setLang, t } from '../src/i18n';
import { Dashboard, modeOf } from '../src/screens/dashboard';
import { health } from '../src/screens/simple';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));
vi.mock('uplot', () => ({ default: class { series: unknown[] = []; setData() {} setSize() {} destroy() {} } }));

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

describe('start: looking for the UPS', () => {
  it('no status yet or detecting: the mode line says "Looking for the UPS"', async () => {
    expect(modeOf(null)).toBe('unknown');
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' }, status: null });
    await act(async () => render(<Dashboard />, root));
    expect(root.querySelector('.mode-text')?.textContent).toBe('Looking for the UPS …');
    expect(root.textContent).not.toContain('No data');
    await act(async () => app.set({ status: { device: { state: 'detecting' }, ups: {} } as unknown as StatusPush }));
    expect(root.querySelector('.mode-text')?.textContent).toBe(t('mode.unknown'));
  });
  it('Simple: no status yet is "looking", not "no communication"', () => {
    const h = health(null, null);
    expect(h.reasons).toEqual([{ key: 'health.detecting' }]);
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('mode.unknown')).toBe('UPS aranıyor …');
  });
});
