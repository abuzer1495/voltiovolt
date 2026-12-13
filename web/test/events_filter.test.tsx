// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 20: the Events screen had no date and no
// text filter.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VltEvent } from '../src/api';
import { setLang, t } from '../src/i18n';
import { Events, filterEvents, localDay } from '../src/screens/events';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const ev = (ts: string, type: string, severity: string, active?: boolean): VltEvent =>
  ({ id: ts, ts, type, severity, data: active === undefined ? {} : { active } } as unknown as VltEvent);
// Local times, so that the test is the same in each time zone.
const at = (d: number, h: number) => new Date(2026, 11, d, h, 0, 0).toISOString();
const LIST = [
  ev(at(9, 10), 'ON_BATTERY', 'WARNING', true),
  ev(at(9, 11), 'ON_MAINS', 'INFO'),
  ev(at(10, 9), 'LOW_BATTERY', 'CRITICAL', true),
  ev(at(11, 8), 'OVERLOAD', 'WARNING', false),
];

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

describe('Events date and text filter', () => {
  it('localDay', () => {
    expect(localDay(at(9, 23))).toBe('2026-12-09');
    expect(localDay('x')).toBe('');
  });
  it('date range: both days included', () => {
    expect(filterEvents(LIST, '', '', '2026-12-10', '').map((e) => e.type)).toEqual(['LOW_BATTERY', 'OVERLOAD']);
    expect(filterEvents(LIST, '', '', '', '2026-12-09').length).toBe(2);
    expect(filterEvents(LIST, '', '', '2026-12-10', '2026-12-10').map((e) => e.type)).toEqual(['LOW_BATTERY']);
  });
  it('text: plain name, code, severity, without case; with the other filters', () => {
    expect(filterEvents(LIST, '', '', '', '', 'BATTERY').map((e) => e.type)).toEqual(['ON_BATTERY', 'LOW_BATTERY']);
    expect(filterEvents(LIST, '', '', '', '', t('plain.OVERLOAD').toUpperCase()).map((e) => e.type)).toEqual(['OVERLOAD']);
    expect(filterEvents(LIST, '', '', '', '', 'critical').length).toBe(1);
    expect(filterEvents(LIST, 'WARNING', '', '2026-12-10', '', '').map((e) => e.type)).toEqual(['OVERLOAD']);
    setLang('tr');
    expect(filterEvents(LIST, '', '', '', '', 'akü').map((e) => e.type)).toContain('LOW_BATTERY');
  });
  it('the screen has the fields and filters the table', async () => {
    fake.handlers.Events = () => ({ events: LIST, next: 0 });
    await act(async () => render(<Events />, root));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(root.querySelector('#ev-from')).not.toBeNull();
    expect(root.querySelector('#ev-to')).not.toBeNull();
    const q = root.querySelector('#ev-text') as HTMLInputElement;
    await act(async () => {
      q.value = 'overload';
      q.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(root.querySelectorAll('tbody tr').length).toBe(1);
    expect(root.textContent).toContain(t('events.count', { shown: 1, loaded: 4 }));
    const clear = [...root.querySelectorAll('button')].find((b) => b.textContent === t('events.clear'))!;
    await act(async () => { clear.click(); });
    expect(root.querySelectorAll('tbody tr').length).toBe(4);
  });
});
