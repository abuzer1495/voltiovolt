// SPDX-License-Identifier: AGPL-3.0-or-later
// GUI row 14 / 23: the Type column shows the plain-language Event name,
// not the code (ON_BATTERY, ONLINE, ...), in English and Turkish.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import en from '../i18n/en.json';
import type { VltEvent } from '../src/api';
import { setLang } from '../src/i18n';
import { EventTable, eventTypeText } from '../src/screens/dashboard';

let root: HTMLElement;
beforeEach(() => {
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLang('en');
});

const ev = (type: string, active?: boolean): VltEvent =>
  ({ id: 1, ts: '2026-12-07T16:46:52Z', type, severity: 'WARNING', data: active === undefined ? {} : { active } }) as unknown as VltEvent;

// Event types of internal/event (event.go, battery.go) and of the policy.
const TYPES = ['ON_BATTERY', 'ONLINE', 'LOW_BATTERY', 'BYPASS_ACTIVE', 'AVR_ACTIVE', 'UPS_FAULT', 'TEST_STARTED', 'UPS_SHUTDOWN_ACTIVE',
  'UPS_WARNING_BITS_CHANGED', 'OVERLOAD', 'OVER_TEMPERATURE', 'RUNTIME_LOW', 'COMM_LOST', 'COMM_RESTORED', 'BATTERY_REPLACE',
  'SHUTDOWN_COUNTDOWN', 'SHUTDOWN_COUNTDOWN_CANCELLED', 'SHUTDOWN_REQUESTED'];

describe('Event type text', () => {
  it('has a plain text for each Event type', () => {
    for (const ty of TYPES) expect((en as Record<string, string>)['plain.' + ty], ty).toBeTruthy();
  });

  it('shows plain text in the table, with no raw code in a tooltip', async () => {
    setLang('tr');
    await act(async () => render(<EventTable list={[ev('ON_BATTERY', true), ev('ONLINE')]} caption="x" />, root));
    const cells = [...root.querySelectorAll('tbody td:nth-child(3)')];
    expect(cells.map((c) => c.textContent)).toEqual(['Elektrik kesintisi: aküde', 'Şebeke geri geldi']);
    expect(cells[0].getAttribute('title')).toBeNull();
    expect(root.textContent).not.toContain('ON_BATTERY');
    expect(root.innerHTML).not.toContain('ON_BATTERY');
  });

  it('shows the code of an unknown type', () => {
    setLang('en');
    expect(eventTypeText('ON_BATTERY')).toBe('Power failure: on battery');
    expect(eventTypeText('NEW_TYPE')).toBe('NEW_TYPE');
  });
});
