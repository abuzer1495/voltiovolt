// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 26: at a power failure only the Dashboard
// mode line told "On battery"; the other screens had no banner.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { PowerBanner } from '../src/banners';
import { setLang, t } from '../src/i18n';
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
function st(on: boolean, extra: Partial<{ comm_lost: boolean; policy_active: boolean }> = {}): StatusPush {
  return {
    device: { state: 'connected' },
    ups: { on_battery: on, comm_lost: !!extra.comm_lost },
    policy_active: !!extra.policy_active,
    measurements: { 'battery.charge': { value: 87 }, 'battery.runtime': { value: 23 } },
  } as unknown as StatusPush;
}
async function show(s: StatusPush | null, countdown = false) {
  await act(async () => render(<PowerBanner s={s} countdown={countdown} />, root));
}

describe('PowerBanner', () => {
  it('on battery: title, charge, runtime, what VLT does', async () => {
    await show(st(true, { policy_active: true }));
    const b = root.querySelector('[role=alert]')!;
    expect(b.textContent).toContain(t('power.banner.title'));
    expect(b.textContent).toContain('Battery 87 %');
    expect(b.textContent).toContain('about 23 min left');
    expect(b.textContent).toContain(t('power.banner.auto'));
  });
  it('policy off: tells to shut down by hand', async () => {
    await show(st(true));
    expect(root.textContent).toContain(t('power.banner.manual'));
  });
  it('a countdown runs: no second action text (the countdown banner tells it)', async () => {
    await show(st(true, { policy_active: true }), true);
    expect(root.textContent).not.toContain(t('power.banner.auto'));
    expect(root.textContent).toContain(t('power.banner.title'));
  });
  it('mains, lost link or no status: no banner', async () => {
    for (const s of [st(false), st(true, { comm_lost: true }), null]) {
      await show(s);
      expect(root.querySelector('.power-banner')).toBeNull();
    }
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('power.banner.title')).toBe('Elektrik kesintisi: UPS aküyle çalışıyor.');
    expect(t('power.banner.charge', { n: 87 })).toBe('Akü %87');
  });
});
