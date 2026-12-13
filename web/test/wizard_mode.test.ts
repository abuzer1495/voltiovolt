// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 31: the wizard of a first start preselected
// Expert (a choice in localStorage from an earlier VoltioVolt).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstStartMode, loadMode, ui, UI_MODE_KEY } from '../src/mode';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

beforeEach(() => {
  fake.reset();
  localStorage.clear();
});

describe('first start mode', () => {
  it('ui.mode not stored: Simple, the old local choice is removed', async () => {
    localStorage.setItem('vlt.ui-mode', 'expert');
    fake.handlers.Settings = () => ({ settings: [{ key: UI_MODE_KEY, value: 'simple', default: true }] });
    expect(await loadMode()).toBe('expert');
    expect(await firstStartMode()).toBe('simple');
    expect(ui.get().mode).toBe('simple');
    expect(localStorage.getItem('vlt.ui-mode')).toBeNull();
    expect(fake.calls.some((c) => c.method === 'SetSetting')).toBe(false);
  });
  it('ui.mode stored (for example Expert): kept', async () => {
    fake.handlers.Settings = () => ({ settings: [{ key: UI_MODE_KEY, value: 'expert', default: false }] });
    await loadMode();
    expect(await firstStartMode()).toBe('expert');
    expect(ui.get().mode).toBe('expert');
  });
  it('no Settings (no PIN in service mode): the local choice is kept', async () => {
    localStorage.setItem('vlt.ui-mode', 'expert');
    fake.handlers.Settings = () => { throw fake.goError('pin_not_set'); };
    await loadMode();
    expect(await firstStartMode()).toBe('expert');
    expect(localStorage.getItem('vlt.ui-mode')).toBe('expert');
  });
});
