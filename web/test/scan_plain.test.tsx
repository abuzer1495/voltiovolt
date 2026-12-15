// SPDX-License-Identifier: AGPL-3.0-or-later
// The port scan explains in plain words what it does and why the user
// types "SCAN PORTS" (first-time user usability test u18, K9). The WARNING
// text of VLT-IS-006 stays the same.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setLang, t } from '../src/i18n';

describe('port scan texts (K9)', () => {
  it('the WARNING text of VLT-IS-006 does not change', () => {
    setLang('en');
    expect(t('device.scan.warning')).toBe('VLT sends the text Q1 to each marked port. Mark only ports with a UPS.');
  });

  it('a plain explanation and the reason of the typed text are on the Device screen', () => {
    const src = readFileSync(join(__dirname, '../src/screens/device.tsx'), 'utf8');
    expect(src).toContain("t('device.scan.explain')");
    expect(src).toContain("t('device.scan.why')");
    // The wizard step has little space: the explanation is behind the "?" help button.
    const wiz = readFileSync(join(__dirname, '../src/screens/wizard.tsx'), 'utf8');
    expect(wiz).toContain("<HelpLine text={t('wizard.scan.intro')} more={t('device.scan.explain') + ' ' + t('device.scan.why')} />");
    setLang('en');
    expect(t('device.scan.explain')).toContain('asks each marked port for the status of the UPS');
    expect(t('device.scan.why')).toContain('by mistake');
    setLang('tr');
    expect(t('device.scan.explain')).toContain('UPS durumunu sorar');
    expect(t('device.scan.why')).toContain('her dilde aynıdır');
    expect(t('wizard.scan.intro')).toContain('bilmiyorsanız');
    setLang('en');
  });
});
