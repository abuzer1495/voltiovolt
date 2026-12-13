// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 22: "Communication lost" gave no help.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { CommLostHelp } from '../src/commhelp';
import { setLang, t } from '../src/i18n';
import { Values } from '../src/screens/dashboard';
import { Simple } from '../src/screens/simple';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  fake.handlers.Settings = () => ({ settings: [] });
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});
function lost(transport = 'serial', port = 'COM3'): StatusPush {
  return {
    device: { state: 'connected', config: { transport, serial_port: port } },
    ups: { comm_lost: true },
    measurements: {},
  } as unknown as StatusPush;
}

describe('CommLostHelp', () => {
  it('lists power, cable, the port with its name, other programs', async () => {
    await act(async () => render(<CommLostHelp s={lost()} />, root));
    const txt = root.textContent ?? '';
    expect(txt).toContain(t('comm.help.power'));
    expect(txt).toContain(t('comm.help.cable'));
    expect(txt).toContain(t('comm.help.port', { port: 'COM3' }));
    expect(txt).toContain(t('comm.help.port.expert'));
    expect(txt).toContain(t('comm.help.other'));
    expect(root.querySelectorAll('li').length).toBe(4);
  });
  it('no port known: general port text', async () => {
    await act(async () => render(<CommLostHelp s={lost('serial', '')} simple />, root));
    expect(root.textContent).toContain(t('comm.help.port.none'));
    expect(root.textContent).toContain(t('comm.help.port.simple'));
  });
  it('Demo: no cable steps', async () => {
    await act(async () => render(<CommLostHelp s={lost('demo')} />, root));
    expect(root.textContent).toContain(t('comm.help.sim'));
    expect(root.querySelectorAll('li').length).toBe(0);
  });
  it('the Dashboard values show the help only while the link is lost', async () => {
    await act(async () => render(<Values s={lost()} />, root));
    expect(root.querySelector('.comm-help')).not.toBeNull();
    const ok = { device: { state: 'connected', config: { transport: 'serial' } }, ups: { comm_lost: false }, measurements: {} } as unknown as StatusPush;
    await act(async () => render(<Values s={ok} />, root));
    expect(root.querySelector('.comm-help')).toBeNull();
  });
  it('Simple mode shows it in the status card', async () => {
    app.set({ status: lost() } as never);
    await act(async () => render(<Simple />, root));
    expect(root.querySelector('.status-card .comm-help')?.textContent).toContain(t('comm.help.port.simple'));
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('comm.help.port', { port: 'COM3' })).toBe('Port doğru: VLT COM3 kullanıyor.');
  });
});
