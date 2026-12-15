// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u18, H6: the system language was Turkish (LANG=tr_TR),
// but the first start was in English, and the language choice was only
// in step 10 of 11. Also the first start showed the Expert mode (an old
// choice in the WebView) before the wizard.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { lang, setLang, t } from '../src/i18n';
import { loadMode, ui, UI_MODE_KEY } from '../src/mode';
import { FirstStartPrompt } from '../src/screens/wizard';
import { loadLanguage } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  localStorage.clear();
  setLang('en');
  fake.handlers.Settings = () => ({ settings: [
    { key: 'ui.language', value: 'en', default: true },
    { key: UI_MODE_KEY, value: 'simple', default: true },
  ] });
  fake.handlers.SetLanguage = () => undefined;
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLang('en');
});

async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}

describe('language of the first start (u18 H6)', () => {
  it('no stored language and an English WebView: the Turkish OS language is used', async () => {
    fake.handlers.OSLanguage = () => 'tr';
    loadLanguage();
    await vi.waitFor(() => expect(lang()).toBe('tr'));
  });

  it('no stored language: an English OS language stays English', async () => {
    fake.handlers.OSLanguage = () => 'en';
    setLang('tr');
    loadLanguage();
    await vi.waitFor(() => expect(lang()).toBe('en'));
  });

  it('a stored language wins over the OS language', async () => {
    fake.handlers.Settings = () => ({ settings: [{ key: 'ui.language', value: 'en', default: false }] });
    fake.handlers.OSLanguage = () => 'tr';
    loadLanguage();
    await settle();
    expect(lang()).toBe('en');
    expect(fake.calls.some((c) => c.method === 'OSLanguage')).toBe(false);
  });

  it('the first-start dialog has the language choice; Türkçe changes the text at once', async () => {
    await act(async () => render(<FirstStartPrompt onStart={() => undefined} onLater={() => undefined} />, root));
    await settle();
    const radios = [...root.querySelectorAll('input[type="radio"][name="prompt-lang"]')] as HTMLInputElement[];
    expect(radios.length).toBe(2);
    expect(root.textContent).toContain(t('lang.tr'));
    await act(async () => {
      radios[0].click();
      radios[0].dispatchEvent(new Event('change', { bubbles: true }));
    });
    await settle();
    expect(lang()).toBe('tr');
    expect(root.querySelector('#wiz-prompt-title')?.textContent).toBe(t('wizard.prompt.title'));
    expect(fake.calls.filter((c) => c.method === 'SetLanguage').map((c) => c.args)).toContainEqual(['tr']);
  });

  it('the first-start dialog starts the Simple mode when ui.mode is not stored', async () => {
    localStorage.setItem('vlt.ui-mode', 'expert');
    await loadMode();
    expect(ui.get().mode).toBe('expert');
    await act(async () => render(<FirstStartPrompt onStart={() => undefined} onLater={() => undefined} />, root));
    await settle();
    expect(ui.get().mode).toBe('simple');
    expect(localStorage.getItem('vlt.ui-mode')).toBeNull();
  });
});
