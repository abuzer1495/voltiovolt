// SPDX-License-Identifier: AGPL-3.0-or-later
// The data folder help tells where the audit log is in the GUI
// (first-time user usability test u18, K14: the user did not find it).
import { describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';

describe('audit log hint (K14)', () => {
  it('names the Security screen in both languages', () => {
    setLang('en');
    expect(t('help.dataDir')).toContain('end of the Security screen');
    expect(t('help.dataDir')).toContain(t('nav.security'));
    setLang('tr');
    expect(t('help.dataDir')).toContain(t('nav.security') + ' ekranının sonunda');
    expect(t('help.dataDir')).toContain(t('audit.title'));
    setLang('en');
  });
});
