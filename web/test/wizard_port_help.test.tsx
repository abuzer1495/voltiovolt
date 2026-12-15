// SPDX-License-Identifier: AGPL-3.0-or-later
// Wizard step "UPS port": the texts name the real buttons and explain the
// two simulator buttons; the help starts with the port help, not with the
// busy port error (first-time user usability test u18, K8).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { Wizard } from '../src/screens/wizard';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  fake.handlers.DevicePorts = () => ({ ports: [] });
  fake.handlers.AuthStatus = () => ({ pin_set: true, elevated: true });
  app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' }, status: null, policy: null, countdown: null, events: [] });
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
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('wizard UPS port step (K8)', () => {
  for (const l of ['en', 'tr'] as const) {
    it('the texts name the real buttons (' + l + ')', async () => {
      setLang(l);
      expect(t('wizard.port.intro')).toContain('"' + t('device.ports.use.short') + '"');
      expect(t('wizard.port.sim')).toContain('"' + t('device.transport.demo') + '"');
      expect(t('wizard.port.sim')).toContain('"' + t('device.transport.test') + '"');
      await show(<Wizard first={false} startAt="port" />);
      expect(root.textContent).toContain(t('device.ports.none'));
      expect(root.textContent).toContain(t('wizard.port.sim'));
      const labels = [...root.querySelectorAll('button')].map((b) => b.textContent?.trim());
      expect(labels).toContain(t('device.transport.demo'));
      expect(labels).toContain(t('device.transport.test'));
    });
  }

  it('the port help starts with where to find the port; the busy text is a condition', () => {
    setLang('en');
    expect(t('help.serial.busy').startsWith('If the port is busy')).toBe(true);
    setLang('tr');
    expect(t('help.serial.busy').startsWith('Port meşgulse')).toBe(true);
  });
});
