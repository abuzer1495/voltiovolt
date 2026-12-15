// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u18, H7: in the Event table, the row "Power failure: on
// battery" stayed "active" after the mains power came back (ONLINE).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VltEvent } from '../src/api';
import { setLang, t } from '../src/i18n';
import { EventTable, endedEvents } from '../src/screens/dashboard';
import { filterEvents } from '../src/screens/events';

vi.mock('../src/bridge', () => import('./fakebridge'));

const ev = (ts: string, type: string, data: Record<string, unknown> = {}, severity = 'WARNING'): VltEvent =>
  ({ ts, type, severity, data } as VltEvent);

const onBattery = ev('2026-12-14T00:58:23+03:00', 'ON_BATTERY', { active: true });
const online = ev('2026-12-14T00:58:33+03:00', 'ONLINE', {}, 'INFO');
const hot = ev('2026-12-14T00:57:20+03:00', 'OVER_TEMPERATURE', { active: true });
const hotEnd = ev('2026-12-14T00:57:40+03:00', 'OVER_TEMPERATURE', { active: false }, 'INFO');
const load = ev('2026-12-14T00:57:00+03:00', 'OVERLOAD', { active: true });

let root: HTMLElement;
beforeEach(() => {
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

function states(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tr of root.querySelectorAll('tbody tr')) {
    const td = tr.querySelectorAll('td');
    out[td[2].textContent ?? ''] = td[3].textContent ?? '';
  }
  return out;
}

describe('ended Events (u18 H7)', () => {
  it('ONLINE ends ON_BATTERY; a clear ends its type; a condition with no end stays active', () => {
    const list = [online, onBattery, hotEnd, hot, load];
    const ended = endedEvents(list);
    expect(ended.has(onBattery)).toBe(true);
    expect(ended.has(hot)).toBe(true);
    expect(ended.has(load)).toBe(false);
    expect(endedEvents([onBattery]).has(onBattery)).toBe(false);
    // an older ONLINE does not end a newer power failure
    expect(endedEvents([onBattery, ev('2026-12-14T00:50:00+03:00', 'ONLINE')]).has(onBattery)).toBe(false);
    // a new start of the same type ends the older one
    const again = ev('2026-12-14T00:59:00+03:00', 'OVERLOAD', { active: true });
    expect(endedEvents([again, load]).has(load)).toBe(true);
    expect(endedEvents([again, load]).has(again)).toBe(false);
  });

  for (const l of ['en', 'tr'] as const) {
    it('the table shows "ended" for the power failure after ONLINE (' + l + ')', async () => {
      setLang(l);
      await act(async () => render(<EventTable list={[online, onBattery, load]} caption="x" />, root));
      const s = Object.entries(states());
      const row = (type: string) => s.find(([k]) => k.startsWith(t('plain.' + type)))?.[1];
      expect(row('ON_BATTERY')).toBe(t('event.ended'));
      expect(row('ON_BATTERY')).not.toBe(t('event.active'));
      expect(row('OVERLOAD')).toBe(t('event.active'));
    });
  }

  it('a filtered table uses all Events to find the end', async () => {
    await act(async () => render(<EventTable list={[onBattery]} all={[online, onBattery]} caption="x" />, root));
    expect(Object.values(states())).toEqual([t('event.ended')]);
  });

  it('the text filter finds the state text of an ended Event', () => {
    const list = [online, onBattery, load];
    expect(filterEvents(list, '', '', '', '', t('event.ended'))).toEqual([onBattery]);
    expect(filterEvents(list, '', '', '', '', t('event.active'))).toEqual([load]);
  });
});
