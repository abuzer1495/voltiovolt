// SPDX-License-Identifier: AGPL-3.0-or-later
// General screen: start at logon and data folder (VLT-IS-008 TASK 03-00-00-001 and 002).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { General } from '../src/screens/general';
import { Security } from '../src/screens/security';
import { app } from '../src/state';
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

async function show(el: preact.JSX.Element, ticks = 2) {
  await act(async () => render(el, root));
  for (let i = 0; i < ticks; i++) {
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  }
}

describe('General start at logon', () => {
  it('hides the switch when the mode is not portable', async () => {
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'service' });
    await show(<General />);
    expect(root.textContent).not.toContain(t('general.startAtLogon'));
  });

  it('shows the switch in portable mode and saves the setting', async () => {
    let on = false;
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable' });
    fake.handlers.StartAtLogon = () => on;
    fake.handlers.SetStartAtLogon = (v: unknown) => { on = !!v; };
    await show(<General />);
    expect(root.textContent).toContain(t('general.startAtLogon'));
    expect(root.textContent).toContain(t('general.startAtLogon.help'));
    const box = root.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(box).toBeTruthy();
    expect(box.checked).toBe(false);
    await act(async () => {
      box.checked = true;
      box.dispatchEvent(new Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(fake.calls.some((c) => c.method === 'SetStartAtLogon' && c.args[0] === true)).toBe(true);
    expect(root.textContent).toContain(t('general.startAtLogon.saved'));
  });
});

describe('General data folder', () => {
  it('hides the path when About has no data_dir', async () => {
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'service' });
    await show(<General />);
    expect(root.textContent).not.toContain(t('general.dataDir'));
  });

  it('shows the data folder path in portable mode', async () => {
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable', data_dir: '/tmp/vv-data' });
    await show(<General />);
    expect(root.textContent).toContain(t('general.dataDir'));
    expect(root.textContent).toContain(t('general.dataDir.help'));
    expect(root.textContent).toContain('/tmp/vv-data');
  });
});

describe('General Set PIN and Remove PIN', () => {
  it('shows Set PIN in portable mode when no PIN is set', async () => {
    app.set({ auth: { pin_set: false, elevated: true } as never });
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable', data_dir: '/tmp/d' });
    await show(<General />);
    expect(root.textContent).toContain(t('pin.set.title'));
    expect(root.textContent).not.toContain(t('pin.remove.title'));
  });

  it('shows Remove PIN in portable mode when a PIN is set, and removes it', async () => {
    let pinSet = true;
    app.set({ auth: { pin_set: true, elevated: true } as never });
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable', data_dir: '/tmp/d' });
    fake.handlers.AuthStatus = () => ({ pin_set: pinSet, elevated: !pinSet });
    fake.handlers.RemovePIN = () => { pinSet = false; };
    await show(<General />);
    expect(root.textContent).toContain(t('pin.remove.title'));
    expect(root.textContent).toContain(t('pin.remove.intro'));
    const input = root.querySelector('#rm-pin') as HTMLInputElement;
    expect(input).toBeTruthy();
    await act(async () => {
      input.value = '7a3k9z';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    const btn = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === t('pin.remove.button')) as HTMLButtonElement;
    await act(async () => {
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(fake.calls.some((c) => c.method === 'RemovePIN' && c.args[0] === '7a3k9z')).toBe(true);
    // After a successful remove, refreshAuth shows Set PIN again, and the
    // Remove PIN section shows only the success message.
    expect(root.textContent).toContain(t('pin.set.title'));
    expect(root.querySelector('#rm-pin')).toBeNull();
    expect(root.querySelector('[role=status].msg-ok')?.textContent).toBe(t('pin.remove.done'));
    // No PIN: no lock state in the header.
    expect(app.get().auth?.pin_set).toBe(false);
    expect(app.get().auth?.elevated).toBe(true);
  });

  it('hides Set PIN and Remove PIN when the mode is not portable', async () => {
    app.set({ auth: { pin_set: false, elevated: false } as never });
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'service' });
    await show(<General />);
    expect(root.textContent).not.toContain(t('pin.set.title'));
    expect(root.textContent).not.toContain(t('pin.remove.title'));
  });
});

describe('Remove PIN on the Security screen', () => {
  it('shows Remove PIN in portable mode when a PIN is set, also when locked, and needs the current PIN', async () => {
    let pinSet = true;
    app.set({ auth: { pin_set: true, elevated: false } as never });
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable' });
    fake.handlers.AuthStatus = () => ({ pin_set: pinSet, elevated: !pinSet });
    fake.handlers.RemovePIN = (pin: unknown) => {
      if (pin !== '7a3k9z') throw fake.goError('pin_incorrect');
      pinSet = false;
    };
    await show(<Security />);
    expect(root.textContent).toContain(t('pin.remove.title'));
    const input = root.querySelector('#rm-pin') as HTMLInputElement;
    const btn = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === t('pin.remove.button')) as HTMLButtonElement;
    await act(async () => {
      input.value = 'wrong1';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(pinSet).toBe(true);
    expect(root.textContent).toContain(t('pin.remove.title'));
    await act(async () => {
      input.value = '7a3k9z';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(fake.calls.some((c) => c.method === 'RemovePIN' && c.args[0] === '7a3k9z')).toBe(true);
    expect(pinSet).toBe(false);
    // The success message stays visible after auth.pin_set becomes false.
    expect(root.querySelector('[role=status].msg-ok')?.textContent).toBe(t('pin.remove.done'));
    expect(root.querySelector('#rm-pin')).toBeNull();
    expect(app.get().auth?.pin_set).toBe(false);
  });

  it('the header lock state changes at once, before auth.status answers', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never });
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'portable' });
    // auth.status does not answer in this test.
    fake.handlers.AuthStatus = () => new Promise(() => undefined);
    fake.handlers.RemovePIN = () => undefined;
    await show(<Security />);
    const input = root.querySelector('#rm-pin') as HTMLInputElement;
    const btn = [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === t('pin.remove.button')) as HTMLButtonElement;
    await act(async () => {
      input.value = '7a3k9z';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      btn.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(app.get().auth?.pin_set).toBe(false);
    expect(root.textContent).toContain(t('pin.remove.done'));
  });

  it('hides Remove PIN when the mode is not portable', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never });
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL', source: 'x', mode: 'service' });
    await show(<Security />);
    expect(root.textContent).not.toContain(t('pin.remove.title'));
  });
});

// Usability test u13, finding 32: About had no links.
describe('General About links', () => {
  it('source code, license text and documentation buttons', async () => {
    fake.handlers.About = () => ({ version: '1', vltd_version: '1', protocol: 1, gui_protocol: 1, license: 'AGPL-3.0-or-later', source: 'https://github.com/abuzer1495/voltiovolt',
      license_url: 'https://github.com/abuzer1495/voltiovolt/blob/main/LICENSE', docs: 'https://github.com/abuzer1495/voltiovolt/tree/main/docs/user', mode: 'service' });
    for (const m of ['OpenSource', 'OpenLicense', 'OpenDocs']) fake.handlers[m] = () => undefined;
    await show(<General />);
    const b = (txt: string) => [...root.querySelectorAll('button')].find((x) => x.textContent === txt)!;
    expect(b(t('about.open.license')).getAttribute('title')).toContain('/LICENSE');
    await act(async () => { b(t('about.open')).click(); b(t('about.open.license')).click(); b(t('about.open.docs')).click(); });
    expect(fake.calls.map((c) => c.method)).toEqual(expect.arrayContaining(['OpenSource', 'OpenLicense', 'OpenDocs']));
  });
  it('the native About text has the links', () => {
    for (const lang of ['en', 'tr'] as const) {
      setLang(lang);
      const s = t('menu.about.text');
      for (const p of ['{version}', '{source}', '{license_url}', '{docs}']) expect(s, lang + p).toContain(p);
    }
  });
});
