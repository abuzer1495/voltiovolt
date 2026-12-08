// SPDX-License-Identifier: AGPL-3.0-or-later
// GUI row 23: the Device screen showed the nominal values as raw JSON
// ({"Value":220,"Valid":true,"Raw":"220.0"}) with English field names.
import { afterEach, describe, expect, it } from 'vitest';
import { setLang } from '../src/i18n';
import { kvRows } from '../src/screens/device';

afterEach(() => setLang('en'));

// The F rating of vlt-simulator (megatec), as the engine sends it.
const rating = {
  Command: 'F',
  Voltage: { Value: 220, Valid: true, Raw: '220.0' },
  Current: { Value: 4, Valid: true, Raw: '004' },
  BatteryVoltage: { Value: 24, Valid: true, Raw: '024.0' },
  Frequency: { Value: 50, Valid: false, Raw: '#50.0' },
};

describe('Device nominal values', () => {
  it('shows numbers with units and translated labels', () => {
    setLang('en');
    expect(kvRows(rating)).toEqual([
      ['Command', 'F'], ['Voltage', '220 V'], ['Current', '4 A'], ['Battery voltage', '24 V'], ['Frequency', '—'],
    ]);
    setLang('tr');
    const tr = kvRows(rating);
    expect(tr[1]).toEqual(['Gerilim', '220 V']);
    expect(tr.map((r) => r[1]).join(' ')).not.toMatch(/[{}"]|Valid|Raw/);
  });

  it('hides the Valid and OK flags and uses them', () => {
    setLang('en');
    const rows = kvRows({ Model: 'X1', ModelValid: true, RatedVA: 1000, RatedVAValid: false, BatteryCount: 2, BatteryCountOK: true,
      PowerFactor: { Value: 0.8, Valid: true, Raw: '0.8' } });
    expect(rows).toEqual([['Model', 'X1'], ['Rated power', '—'], ['Battery count', '2'], ['Power factor', '0.8 %']]);
  });
});
