// SPDX-License-Identifier: AGPL-3.0-or-later
// A low battery on battery power gives a red banner that tells to act now
// (first-time user usability test u18, K6).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { PowerBanner } from '../src/banners';
import { setLang, t } from '../src/i18n';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

function st(low: boolean, policy = false, flagOnly = false): StatusPush {
  return {
    ts: '2026-12-14T10:00:00Z',
    device: { state: 'connected' },
    ups: { on_battery: true, low_battery: low && !flagOnly, comm_lost: false, active: low ? ['ON_BATTERY', 'LOW_BATTERY'] : ['ON_BATTERY'] },
    measurements: { 'battery.charge': { name: 'battery.charge', unit: '%', value: low ? 15 : 80, source: 'q1' } },
    countdown: { active: false, remaining_seconds: 0, cancelable: true, requested: false },
    policy_active: policy,
  } as StatusPush;
}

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
  setLang('en');
});

async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
}

describe('low battery banner (K6)', () => {
  it('a normal power failure stays yellow', async () => {
    await show(<PowerBanner s={st(false)} countdown={false} />);
    const b = root.querySelector('.power-banner')!;
    expect(b.classList.contains('banner-warn')).toBe(true);
    expect(b.classList.contains('banner-crit')).toBe(false);
    expect(b.textContent).toContain(t('power.banner.title'));
  });

  it('a low battery is red and tells to save the work now', async () => {
    await show(<PowerBanner s={st(true)} countdown={false} />);
    const b = root.querySelector('.power-banner')!;
    expect(b.classList.contains('banner-crit')).toBe(true);
    expect(b.textContent).toContain(t('power.banner.low.title'));
    expect(b.textContent).toContain(t('power.banner.low.manual'));
    expect(b.textContent).toContain(t('power.banner.charge', { n: 15 }));
  });

  it('the LOW_BATTERY condition alone is enough, and the automatic shutdown text changes', async () => {
    await show(<PowerBanner s={st(true, true, true)} countdown={false} />);
    const b = root.querySelector('.power-banner')!;
    expect(b.classList.contains('banner-crit')).toBe(true);
    expect(b.textContent).toContain(t('power.banner.low.auto'));
  });

  it('Turkish text', async () => {
    setLang('tr');
    await show(<PowerBanner s={st(true)} countdown={false} />);
    expect(root.textContent).toContain('Akü düşük');
    expect(root.textContent).toContain('hemen kaydedin');
  });
});
