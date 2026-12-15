// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u18, H3: the wizard showed the end of the Telegram pairing
// code as a raw UTC value ("It expires at 2026-12-13T22:04:28Z."). It must
// show the local date and time, as the Notifications screen does.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { time } from '../src/format';
import { setLang, t } from '../src/i18n';
import { Wizard } from '../src/screens/wizard';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
let expires = '';
beforeEach(() => {
  fake.reset();
  expires = new Date(Date.now() + 10 * 60 * 1000).toISOString().replace(/\.\d+Z$/, 'Z');
  fake.handlers.TelegramPairStart = () => ({ code: '654321', expires });
  fake.handlers.Channels = () => ({ channels: [], email_presets: [] });
  fake.handlers.TelegramChats = () => ({ chats: [] });
  fake.handlers.Settings = () => ({ settings: [] });
  app.set({
    auth: { pin_set: true, elevated: true },
    conn: { state: 'connected', since: '' },
    status: null,
    policy: null,
    countdown: null,
    events: [],
  });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('wizard Telegram step: end of the pairing code (u18 H3)', () => {
  for (const l of ['en', 'tr'] as const) {
    it('shows the local time, not the raw UTC value (' + l + ')', async () => {
      setLang(l);
      await act(async () => render(<Wizard startAt="telegram" />, root));
      await settle();
      const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === t('notify.telegram.pair.button'));
      expect(b).toBeTruthy();
      await act(async () => { b!.click(); });
      await settle();
      const banner = root.querySelector('.banner-info')?.textContent ?? '';
      expect(banner).toBe(t('notify.telegram.code', { code: '654321', until: time(expires) }));
      expect(banner).not.toContain(expires);
      expect(banner).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    });
  }
});
