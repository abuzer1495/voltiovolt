// SPDX-License-Identifier: AGPL-3.0-or-later
// The end of a condition reads as an end, not as a new problem
// (first-time user usability test u18, K18).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { VltEvent } from '../src/api';
import { setLang, t } from '../src/i18n';
import { EventTable, eventTitle, eventTypeText } from '../src/screens/dashboard';

vi.mock('../src/bridge', () => import('./fakebridge'));

function ev(active: boolean | undefined, sev = 'INFO'): VltEvent {
  return { id: 1, ts: '2026-12-14T00:57:29Z', type: 'OVER_TEMPERATURE', severity: sev, data: active === undefined ? {} : { active } } as unknown as VltEvent;
}

let root: HTMLElement;
beforeEach(() => {
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLang('en');
});

describe('ended Events (K18)', () => {
  it('the title of an ended condition says "ended"', () => {
    const title = eventTypeText('OVER_TEMPERATURE');
    expect(eventTitle(ev(false))).toBe(t('plain.ended', { title }));
    expect(eventTitle(ev(true, 'WARNING'))).toBe(title);
    expect(eventTitle(ev(undefined))).toBe(title);
  });

  it('the table row of the end has the ended title and state (TR)', async () => {
    setLang('tr');
    await act(async () => render(<EventTable list={[ev(false), ev(true, 'WARNING')]} caption="x" />, root));
    const rows = [...root.querySelectorAll('tbody tr')].map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent));
    expect(rows[0][2]).toBe(eventTypeText('OVER_TEMPERATURE') + ': sona erdi');
    expect(rows[0][3]).toBe('sona erdi');
    expect(rows[1][2]).toBe(eventTypeText('OVER_TEMPERATURE'));
    // The end in the same list ends the active row (u18 H7): it reads "ended", not "active".
    expect(rows[1][3]).toBe(t('event.ended'));
    expect(rows[1][3]).not.toBe(t('event.active'));
    expect(root.textContent).not.toContain('temizlendi');
  });
});
