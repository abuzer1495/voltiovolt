// SPDX-License-Identifier: AGPL-3.0-or-later
// GUI row 12: while the communication with the UPS is lost (COMM_LOST),
// the portable header shows the lost link, also for the test transport,
// and the dashboard and Simple mode show no stale values.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusPush } from '../src/api';
import { ConnState } from '../src/components';
import { setLang } from '../src/i18n';
import { Values, liveValues } from '../src/screens/dashboard';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

function status(transport: string, commLost: boolean): StatusPush {
  return {
    ts: '2026-12-07T10:00:00Z',
    device: { state: 'connected', config: { transport, serial_port: 'COM3' } },
    ups: { on_battery: false, low_battery: false, comm_lost: commLost, active: commLost ? ['COMM_LOST'] : [] },
    measurements: { 'input.voltage': { name: 'input.voltage', unit: 'V', value: 230, source: 'Q1' } },
  } as unknown as StatusPush;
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
  await act(() => render(el, root));
}

describe('comm lost', () => {
  const conn = { state: 'connected', since: '' } as const;
  it('the portable header shows the lost link', async () => {
    for (const tr of ['test', 'demo', 'serial']) {
      await show(<ConnState conn={conn} status={status(tr, true)} />);
      expect(root.textContent, tr).toContain('No communication with the UPS');
      expect(root.querySelector('.conn-disconnected'), tr).not.toBeNull();
    }
    setLang('tr');
    await show(<ConnState conn={conn} status={status('test', true)} />);
    expect(root.textContent).toContain('UPS ile iletişim yok');
    setLang('en');
    await show(<ConnState conn={conn} status={status('test', false)} />);
    expect(root.textContent).toContain('Test connection');
    expect(root.querySelector('.conn-connected')).not.toBeNull();
  });
  it('the values are cleared and marked', async () => {
    expect(liveValues(status('test', true))).toEqual({});
    expect(Object.keys(liveValues(status('test', false)))).toEqual(['input.voltage']);
    await show(<Values s={status('test', true)} />);
    expect(root.textContent).toContain('no current values');
    expect(root.textContent).not.toContain('230');
    await show(<Values s={status('test', false)} />);
    expect(root.textContent).not.toContain('no current values');
    expect(root.textContent).toContain('230');
  });
});
