// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 19: Help opened the English guide also from
// the Turkish GUI, without a note, and not at the part of the screen.
import { describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { HELP_SECTION, setHelpScreen } from '../src/native';
import { routes } from '../src/app';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));
vi.mock('uplot', () => ({ default: class { series: unknown[] = []; setData() {} setSize() {} destroy() {} } }));

describe('Help: language and section', () => {
  it('the menu texts tell that the guide is online and in English', () => {
    setLang('en');
    expect(t('menu.help.docs')).toContain('English');
    expect(t('menu.tools.simhelp')).toContain('English');
    setLang('tr');
    expect(t('menu.help.docs')).toContain('İngilizce');
    expect(t('menu.tools.simhelp')).toContain('İngilizce');
  });
  it('each screen has a section; the Go side gets it once per change', async () => {
    for (const r of routes) expect(HELP_SECTION[r.id], r.id).toBeTruthy();
    fake.reset();
    setHelpScreen('policy');
    setHelpScreen('notifications'); // the same section: no second call
    setHelpScreen('security');
    setHelpScreen('unknown-screen');
    await Promise.resolve();
    expect(fake.calls.filter((c) => c.method === 'SetHelpSection').map((c) => c.args[0])).toEqual(['policy', 'pin', '']);
  });
});
