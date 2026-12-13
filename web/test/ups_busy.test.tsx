// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 21: after Beeper off the buttons were
// disabled for some seconds with only a general text at the end of the
// screen; a second click was ignored without a message.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { UPSControl } from '../src/screens/ups';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  app.set({ auth: { pin_set: true, elevated: true } as never });
  fake.handlers.UPSControlCapabilities = () => ({ connected: true, functions: ['beeper', 'test.10s', 'test.cancel'] });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  vi.useRealTimers();
});
function button(text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error('no button ' + text);
  return b;
}

describe('UPS command in progress', () => {
  it('the card of the button tells which command runs, with the seconds; then the result', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let done: (v: unknown) => void = () => undefined;
    fake.handlers.UPSBeeperSet = () => new Promise((r) => { done = r; });
    await act(async () => render(<UPSControl />, root));
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    await act(async () => { button(t('ups.beeper.off')).click(); });
    const card = root.querySelector('[aria-labelledby=ups-beeper-title]')!;
    const note = () => card.querySelector('.busy')?.textContent ?? '';
    expect(note()).toContain(t('ups.busy.action', { action: t('ups.beeper.off'), s: 0 }));
    expect(button(t('ups.beeper.on')).disabled).toBe(true);
    expect(button(t('ups.beeper.off')).getAttribute('aria-busy')).toBe('true');
    // The test card does not show the note.
    expect(root.querySelector('[aria-labelledby=ups-test-title] .busy')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(3100); });
    expect(note()).toContain('(3 s)');
    await act(async () => { done({ function: 'beeper', verified: true, sends: 1 }); await vi.advanceTimersByTimeAsync(0); });
    expect(card.querySelector('.busy')).toBeNull();
    expect(button(t('ups.beeper.on')).disabled).toBe(false);
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('ups.busy.action', { action: 'Bip kapalı', s: 2 })).toContain('"Bip kapalı" komutu çalışıyor');
  });
});
