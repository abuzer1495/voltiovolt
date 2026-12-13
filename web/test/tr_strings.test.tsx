// SPDX-License-Identifier: AGPL-3.0-or-later
// Turkish text checks after the full GUI retest: the audit log column,
// the vltd and beeper audit actions, and the Vault key mode names.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setLang, t } from '../src/i18n';
import { keyModeText, VaultView } from '../src/screens/security';

const en = JSON.parse(readFileSync(join(__dirname, '../i18n/en.json'), 'utf8')) as Record<string, string>;
const tr = JSON.parse(readFileSync(join(__dirname, '../i18n/tr.json'), 'utf8')) as Record<string, string>;
const MODES = ['host', 'tpm2', 'host+tpm2', 'dpapi', 'secret-service', 'file', 'unknown'];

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

describe('Turkish audit texts', () => {
  it('uses the correct words', () => {
    expect(tr['audit.actor']).toBe('Yapan');
    expect(tr['audit.a.vltd_start']).toBe('vltd başladı');
    expect(tr['audit.a.vltd_stop']).toBe('vltd durdu');
    expect(tr['audit.a.ups_beeper_set']).toBe('UPS sesli uyarısı değiştirildi');
    const all = Object.values(tr).join('\n');
    expect(all).not.toMatch(/Yapın|uyarsı|\bvtd\b/);
  });
});

describe('Vault key mode names', () => {
  it('has a name in en and tr for each key mode of internal/vault', () => {
    for (const m of MODES) {
      const k = 'vault.keymode.' + m.replace(/[^A-Za-z0-9]+/g, '_');
      expect(en[k], k).toBeTruthy();
      expect(tr[k], k).toBeTruthy();
    }
  });
  it('translates the mode, and an unknown value stays as it is', () => {
    setLang('tr');
    expect(keyModeText('file')).toBe('veri klasöründe anahtar dosyası');
    expect(keyModeText('host+tpm2')).toBe('bu bilgisayarın anahtarı ve TPM2');
    expect(keyModeText('new-mode')).toBe('new-mode');
    setLang('en');
    expect(keyModeText('file')).toBe('key file in the data folder');
  });
  it('the Security screen shows the translated name, with the raw value as tooltip', async () => {
    setLang('tr');
    const st = { vault: { state: 'reduced protection', reason: 'key mode file: Secret Service is not available', key_mode: 'file' } } as never;
    await act(async () => render(<VaultView st={st} />, root));
    const p = [...root.querySelectorAll('p')].find((x) => x.textContent?.startsWith('Anahtar modu'));
    expect(p?.textContent).toBe(t('vault.keymode', { mode: 'veri klasöründe anahtar dosyası' }));
    expect(p?.getAttribute('title')).toBe('file');
    expect(root.textContent).not.toContain('Anahtar modu: file');
  });
});

// Usability test u13, finding 7: English words in the Turkish texts.
describe('Turkish texts without English leftovers', () => {
  it('the severity help uses the Turkish severity names', () => {
    setLang('tr');
    for (const k of ['help.severity', 'help.severity.more']) {
      expect(t(k)).not.toMatch(/\b(INFO|WARNING|CRITICAL)\b/);
      for (const s of ['INFO', 'WARNING', 'CRITICAL']) expect(t(k)).toContain(t('sev.' + s));
    }
  });
  it('the Secret Service has a Turkish name', () => {
    setLang('tr');
    expect(t('vault.keymode.secret_service')).toContain('sistem anahtarlığı');
    expect(t('vault.reasonText.fileNoSecretService')).toContain('sistem anahtarlığı');
  });
  it('the Vault reset label tells that the text is the same in all languages', () => {
    setLang('tr');
    expect(t('reset.label', { text: 'RESET VAULT' })).toContain('her dilde aynıdır');
  });
});
