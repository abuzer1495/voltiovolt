// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 2: "Send test message" for Telegram with no
// token gave only "A value is not permitted.".
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChannelInfo, ChannelsList } from '../src/api';
import { setLang, t } from '../src/i18n';
import { Notifications, testProblem } from '../src/screens/notifications';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

function list(tg: Partial<ChannelInfo>): ChannelsList {
  return {
    channels: [{ name: 'telegram', enabled: false, min_severity: 'WARNING', secret: { id: 'telegram.token', set: false }, chats: 0, ...tg }],
    email_presets: [],
  };
}

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.TelegramChats = () => ({ chats: [] });
  app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

async function tick() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
async function pressTest(l: ChannelsList) {
  fake.handlers.Channels = () => structuredClone(l);
  await act(async () => render(<Notifications />, root));
  await tick();
  await tick();
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === t('notify.test'));
  if (!b) throw new Error('no test button');
  await act(async () => { b.click(); });
  await tick();
  return root.querySelector('[role=alert]')?.textContent ?? '';
}

describe('Telegram test message without token or chat', () => {
  it('no token: tells to save the token, does not call vltd', async () => {
    let sent = 0;
    fake.handlers.ChannelTest = () => { sent++; return { ok: true }; };
    const msg = await pressTest(list({}));
    expect(msg).toBe(t('notify.test.telegram.notoken'));
    expect(msg).not.toBe(t('err.invalid'));
    expect(sent).toBe(0);
  });
  it('token but no chat: tells to pair a chat', async () => {
    const msg = await pressTest(list({ secret: { id: 'telegram.token', set: true, hint: 'wxyZ' } }));
    expect(msg).toBe(t('notify.test.telegram.nochat'));
  });
  it('vltd answers invalid: the chat message, not the general text', async () => {
    fake.handlers.ChannelTest = () => { throw fake.goError('invalid'); };
    const msg = await pressTest(list({ secret: { id: 'telegram.token', set: true }, chats: 1 }));
    expect(msg).toBe(t('notify.test.telegram.nochat'));
  });
  it('other channels are not checked', () => {
    expect(testProblem({ name: 'email', enabled: false, min_severity: 'WARNING', chats: 0 })).toBeNull();
    expect(testProblem({ name: 'telegram', enabled: false, min_severity: 'WARNING', secret: { id: 'x', set: true }, chats: 2 })).toBeNull();
  });
  it('Turkish texts', () => {
    setLang('tr');
    expect(t('notify.test.telegram.notoken')).toContain('belirtecini');
    expect(t('notify.test.telegram.nochat')).toContain('eşleştirin');
  });
});

// Usability test u18, H4: the message said that "Pair a chat" is below,
// but the button is above the test button and its message.
describe('Telegram test message: place of "Pair a chat" (u18 H4)', () => {
  for (const l of ['en', 'tr'] as const) {
    it('says above, and the button is above the message (' + l + ')', async () => {
      setLang(l);
      await pressTest(list({ secret: { id: 'telegram.token', set: true, hint: 'wxyZ' } }));
      const alert = root.querySelector('[role=alert]') as HTMLElement;
      expect(alert.textContent).toBe(t('notify.test.telegram.nochat'));
      const pair = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === t('notify.telegram.pair.button'));
      expect(pair).toBeTruthy();
      expect(pair!.compareDocumentPosition(alert) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(alert.textContent).toContain(l === 'tr' ? 'yukarıda' : 'above');
      expect(alert.textContent).not.toContain(l === 'tr' ? 'aşağıda' : 'below');
    });
  }
});
