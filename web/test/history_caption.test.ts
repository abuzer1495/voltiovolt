// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 27: the 1 hour chart table caption read
// "45 of 45 points" (Turkish "45 nokta içinden 45").
import { describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/i18n';
import { tableCaption } from '../src/screens/history';

vi.mock('../src/bridge', () => import('./fakebridge'));

describe('history table caption', () => {
  it('all points: the number once', () => {
    setLang('en');
    expect(tableCaption('Voltages', 45, 45)).toBe('Voltages: 45 points');
    expect(tableCaption('Voltages', 1, 1)).toBe('Voltages: 1 point');
    setLang('tr');
    expect(tableCaption('Gerilimler', 45, 45)).toBe('Gerilimler: 45 nokta');
  });
  it('a sample: n of total shown', () => {
    setLang('en');
    expect(tableCaption('Voltages', 48, 1440)).toBe('Voltages: 48 of 1440 points shown');
    setLang('tr');
    expect(tableCaption('Gerilimler', 48, 1440)).toBe('Gerilimler: 1440 noktadan 48 tanesi gösteriliyor');
  });
});
