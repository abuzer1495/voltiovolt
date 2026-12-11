// SPDX-License-Identifier: AGPL-3.0-or-later
// GUI row 22: the Vault reason is shown in the current language. Each
// fixed reason text of internal/vault has a text in both i18n files.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import en from '../i18n/en.json';
import tr from '../i18n/tr.json';
import { setLang } from '../src/i18n';
import { vaultReason } from '../src/screens/security';
import { VAULT_REASONS } from '../src/vaultreason';

const VAULT = join(__dirname, '../../internal/vault');

/** goReasons returns the fixed reason texts of the Go Vault code. */
function goReasons(): string[] {
  const out = new Set<string>();
  for (const f of readdirSync(VAULT)) {
    if (!f.endsWith('.go') || f.endsWith('_test.go')) continue;
    const src = readFileSync(join(VAULT, f), 'utf8');
    for (const m of src.matchAll(/setLocked\(ctx, "([^"]+)"/g)) out.add(m[1]);
    for (const m of src.matchAll(/Reason(?:\w*)?\s*[:=]\s*"([^"]+)"/g)) out.add(m[1]);
  }
  return [...out].sort();
}

describe('vault reason', () => {
  afterEach(() => setLang('en'));
  it('each Go reason has a text in both languages', () => {
    const reasons = goReasons();
    expect(reasons.length).toBeGreaterThanOrEqual(6);
    for (const r of reasons) {
      const slug = VAULT_REASONS[r];
      expect(slug, r).toBeTruthy();
      expect((en as Record<string, string>)['vault.reasonText.' + slug], r).toBeTruthy();
      expect((tr as Record<string, string>)['vault.reasonText.' + slug], r).toBeTruthy();
    }
  });
  it('is translated, and an unknown reason stays', () => {
    setLang('tr');
    expect(vaultReason('key mode file: Secret Service is not available')).toBe('anahtar modu dosya: sistem anahtarlığı (Secret Service) kullanılamıyor');
    expect(vaultReason('no DEK')).toBe('henüz anahtar dosyası (DEK) yok');
    expect(vaultReason('something new')).toBe('something new');
    expect(vaultReason('')).toBe('—');
    setLang('en');
    expect(vaultReason('host binding failed')).toBe('the binding to this computer failed');
  });
});
