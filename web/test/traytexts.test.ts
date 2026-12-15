// SPDX-License-Identifier: AGPL-3.0-or-later
// GUI row 24: the native "still monitoring" hint and the quit
// confirmation use the texts of the current language. The front end
// sends them to the Go side with the tray texts.
import { describe, expect, it, vi } from 'vitest';
import { setLang } from '../src/i18n';
import { start } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

function lastTexts(): Record<string, string> {
  const c = fake.calls.filter((x) => x.method === 'SetTrayTexts').at(-1);
  return (c?.args[0] ?? {}) as Record<string, string>;
}

describe('tray texts', () => {
  it('include the native dialog texts and follow the language', () => {
    fake.reset();
    fake.handlers.Connection = () => ({ state: 'disconnected', since: '' });
    fake.handlers.Last = () => ({});
    setLang('en');
    start();
    expect(lastTexts()).toMatchObject({
      quit: 'Quit',
      cancel: 'Cancel',
      still_monitoring: 'VoltioVolt continues to monitor the UPS in the tray.',
      still_monitoring_minimised: 'VoltioVolt continues to monitor the UPS. The window is minimised: open it again from the taskbar.',
      quit_confirm: 'If you quit, VoltioVolt stops the monitoring and the automatic shutdown.',
    });
    setLang('tr');
    expect(lastTexts()).toMatchObject({
      quit: 'Çık',
      cancel: 'Vazgeç',
      still_monitoring: 'VoltioVolt, UPS izlemeye tepside devam eder.',
      still_monitoring_minimised: 'VoltioVolt, UPS izlemeye devam eder. Pencere küçültüldü: görev çubuğundan yeniden açın.',
      quit_confirm: 'Çıkarsanız VoltioVolt izlemeyi ve otomatik kapatmayı durdurur.',
    });
    setLang('en');
  });
});
