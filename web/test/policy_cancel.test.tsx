// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 8: the policy edit form had no Cancel button.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PolicyInfo } from '../src/api';
import { setLang, t } from '../src/i18n';
import { FIELDS } from '../src/policyform';
import { Policy } from '../src/screens/policy';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const settings = Object.fromEntries(FIELDS.map((f) => [f.key, f.def])) as unknown as PolicyInfo['settings'];
const V1 = 'v1abcdef0123456789';
const passed = { id: 1, time: '2026-11-10T10:00:00Z', version: V1, passed: true, result: { version: V1, passed: true, time: '', scenarios: [] } };
const pol: PolicyInfo = { settings, version: V1, active: false, fallback: false, last_simulation: passed };

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.ShutdownStatus = () => ({ active: false });
  fake.handlers.Policy = () => pol;
  app.set({ auth: { pin_set: true, elevated: true } as never, policy: pol });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
function byText(text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error('no button ' + text);
  return b;
}

describe('policy edit form Cancel', () => {
  it('Cancel closes the form, sends nothing and enables Activate again', async () => {
    await act(async () => render(<Policy />, root));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    await act(async () => { byText(t('policy.edit')).click(); });
    const e = root.querySelector('#pf-countdown_seconds') as HTMLInputElement;
    await act(async () => {
      e.value = '120';
      e.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(byText(t('policy.activate')).disabled).toBe(true);
    await act(async () => { byText(t('common.cancel')).click(); });
    expect(root.querySelector('#edit-title')).toBeNull();
    expect(fake.calls.map((c) => c.method)).not.toContain('SetPolicy');
    expect(byText(t('policy.activate')).disabled).toBe(false);
    // Open again: the form shows the saved values, not the cancelled change.
    await act(async () => { byText(t('policy.edit')).click(); });
    expect((root.querySelector('#pf-countdown_seconds') as HTMLInputElement).value).toBe(String(settings.countdown_seconds));
  });
});
