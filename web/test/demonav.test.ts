// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyDemoNav, parseDemoHash } from '../src/demonav';
import { ui } from '../src/mode';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

describe('parseDemoHash', () => {
  it('parses screens, modes, wizard steps and help', () => {
    expect(parseDemoHash('#device')).toEqual({ route: 'device' });
    expect(parseDemoHash('#simple')).toEqual({ mode: 'simple', route: 'dashboard' });
    expect(parseDemoHash('#expert')).toEqual({ mode: 'expert', route: 'dashboard' });
    expect(parseDemoHash('#wizard')).toEqual({ wizard: true });
    expect(parseDemoHash('#wizard/pin')).toEqual({ wizard: 'pin' });
    expect(parseDemoHash('#wizard/email2')).toEqual({ wizard: 'email2' });
    expect(parseDemoHash('#help')).toEqual({ mode: 'expert', route: 'device', help: true });
    expect(parseDemoHash('')).toEqual({});
  });
});

describe('applyDemoNav help', () => {
  afterEach(() => {
    delete window.__VLT_DEMO_NAV__;
    delete window.__VLT_DEMO_HELP__;
    location.hash = '';
    fake.reset();
  });
  it('opens the help also when the start mode is Simple', () => {
    ui.set({ mode: 'simple', loaded: true });
    window.__VLT_DEMO_NAV__ = true;
    location.hash = '#help';
    applyDemoNav();
    expect(window.__VLT_DEMO_HELP__).toBe(true);
    expect(ui.get().mode).toBe('expert');
    expect(fake.calls.some((c) => c.method === 'SetSetting' && c.args[0] === 'ui.mode' && c.args[1] === 'expert')).toBe(true);
    expect(location.hash).toBe('#device');
  });
  it('does nothing without the test-build flag', () => {
    ui.set({ mode: 'simple', loaded: true });
    location.hash = '#help';
    applyDemoNav();
    expect(window.__VLT_DEMO_HELP__).toBeUndefined();
    expect(ui.get().mode).toBe('simple');
  });
});
