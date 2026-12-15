// SPDX-License-Identifier: AGPL-3.0-or-later
// User texts without technical terms where a plain text is possible
// (first-time user usability test u18, K17). The technical facts stay in
// the "more" help text.
import { describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';

describe('plain texts (K17)', () => {
  it('has no jargon in the main texts', () => {
    for (const l of ['en', 'tr'] as const) {
      setLang(l);
      expect(t('notify.secret.hint', { hint: 'Ab3x' })).not.toMatch(/write-only|yalnızca yazılır/);
      expect(t('notify.secret.unset')).not.toMatch(/write-only|yalnızca yazılır/);
      expect(t('help.email.oauth')).not.toMatch(/PKCE|OAuth|127\.0\.0\.1/);
      expect(t('help.email.oauth.more')).toMatch(/PKCE/);
      expect(t('help.email.oauth.more')).toMatch(/127\.0\.0\.1/);
      expect(t('help.email.oauth.more')).toMatch(/gmail\.send/);
      expect(t('help.policy.trigger.low_battery_flag')).not.toContain('LOW_BATTERY');
      expect(t('ups.r.verified', { action: 'x', sends: 1 })).not.toContain('VLT');
      expect(t('login.forgot.confirm')).toContain('RESET');
    }
    setLang('tr');
    expect(t('login.forgot.confirm')).toContain('her dilde aynıdır');
    expect(t('notify.secret.hint', { hint: 'Ab3x' })).toContain('Ab3x');
    setLang('en');
  });
});
