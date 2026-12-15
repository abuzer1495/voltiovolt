// SPDX-License-Identifier: AGPL-3.0-or-later
// A failed test message tells the safe reason (usability test u18, K3).
import { describe, expect, it } from 'vitest';
import { errText } from '../src/components';
import { setLang, t } from '../src/i18n';

const REASONS = ['host', 'connect', 'timeout', 'tls', 'auth', 'password'];

describe('test message failure reasons (K3)', () => {
  it('each reason code has its own text that starts with the general text', () => {
    for (const l of ['en', 'tr'] as const) {
      setLang(l);
      const general = t('err.send_failed').replace(/\.$/, '');
      const texts = REASONS.map((r) => errText('send_failed_' + r));
      for (const s of texts) {
        expect(s.startsWith(general + ':'), s).toBe(true);
        expect(s).not.toBe(t('err.ipc_error'));
      }
      expect(new Set(texts).size).toBe(REASONS.length);
    }
    setLang('en');
  });

  it('the texts tell what to check', () => {
    setLang('en');
    expect(errText('send_failed_host')).toContain('server name was not found');
    expect(errText('send_failed_auth')).toContain('refused the user name or the password');
    setLang('tr');
    expect(errText('send_failed_auth')).toContain('kullanıcı adını veya parolayı reddetti');
    expect(errText('send_failed_timeout')).toContain('zamanında yanıt vermedi');
    setLang('en');
  });
});
