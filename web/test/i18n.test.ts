// SPDX-License-Identifier: AGPL-3.0-or-later
// TASK 03-00-00-008 step 1: all user text is in i18n/en.json and
// i18n/tr.json. A missing key fails; hardcoded text in a component fails.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../i18n/en.json';
import tr from '../i18n/tr.json';
import { hardcoded, read, sources } from './source';

const EN = en as Record<string, string>;
const TR = tr as Record<string, string>;

function vars(s: string): string[] {
  return [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe('i18n files', () => {
  it('have the same keys', () => {
    expect(Object.keys(TR).filter((k) => !(k in EN))).toEqual([]);
    expect(Object.keys(EN).filter((k) => !(k in TR))).toEqual([]);
  });
  it('have no empty text', () => {
    for (const d of [EN, TR]) for (const [k, v] of Object.entries(d)) expect(v.trim(), k).not.toBe('');
  });
  it('have the same {name} values in each language', () => {
    for (const k of Object.keys(EN)) expect(vars(TR[k] ?? ''), k).toEqual(vars(EN[k]));
  });
  it('Turkish text has no broken characters and no ASCII spellings', () => {
    const all = Object.values(TR).join('\n');
    expect(all).toMatch(/[çğıöşüÇĞİÖŞÜ]/);
    expect(all).not.toMatch(/Ã|Å|Ä°|Ä±|Ã¼|\uFFFD/); // UTF-8 read as Latin-1
    // Frequent ASCII spellings of Turkish words.
    const words = ['baglanti', 'baglan', 'guc', 'sifre', 'gecmis', 'guvenlik', 'cikis', 'giris', 'dusuk', 'yuksek',
      'surum', 'degistir', 'degisti', 'kullanici', 'ayarlari', 'olaylari', 'islem', 'kaynak kodu acik', 'yanlis', 'dogru',
      'calisiyor', 'sebeke', 'ozellik', 'sifirla', 'onayla', 'gun', 'saat dilimi', 'acil', 'kisa', 'uzun sure'];
    const ascii = new RegExp('(?<!\\p{L})(' + words.join('|') + ')(?!\\p{L})', 'iu');
    for (const [k, v] of Object.entries(TR)) expect(ascii.test(v), k + ': ' + v).toBe(false);
  });
});

/** keyRefs returns the literal keys of t('...') and the prefixes of t('x.' + y). */
function keyRefs(src: string): { keys: string[]; prefixes: string[] } {
  const keys = [...src.matchAll(/\bt\(\s*'([^']+)'\s*[,)]/g)].map((m) => m[1]);
  const prefixes = [...src.matchAll(/\bt\(\s*'([^']+\.)'\s*\+/g)].map((m) => m[1]);
  // t(cond ? 'a' : 'b')
  for (const m of src.matchAll(/\bt\(\s*[^'()]+\?\s*'([^']+)'\s*:\s*'([^']+)'/g)) keys.push(m[1], m[2]);
  return { keys, prefixes };
}

describe('components', () => {
  const files = sources();
  it('use only keys that exist', () => {
    const missing: string[] = [];
    for (const f of files) {
      const { keys, prefixes } = keyRefs(read(f));
      for (const k of keys) if (!(k in EN) || !(k in TR)) missing.push(f.split('/src/')[1] + ': ' + k);
      for (const p of prefixes)
        if (!Object.keys(EN).some((k) => k.startsWith(p))) missing.push(f.split('/src/')[1] + ': ' + p + '*');
    }
    expect(missing).toEqual([]);
  });
  it('have no hardcoded user text', () => {
    const found: string[] = [];
    for (const f of sources(undefined, /\.tsx$/)) for (const h of hardcoded(read(f))) found.push(f.split('/src/')[1] + ': ' + h);
    expect(found).toEqual([]);
  });
  it('the scan finds hardcoded text (self test)', () => {
    expect(hardcoded('<p>Hello</p>')).toEqual(['Hello']);
    expect(hardcoded("<b>{'Merhaba dünya'}</b>")).toEqual(['Merhaba dünya']);
    expect(hardcoded('<button aria-label="Close">x</button>')).toContain('aria-label=Close');
    expect(hardcoded("<p>{t('a.b')}</p><span>{' · '}</span>")).toEqual([]);
  });
  it('the key check finds a missing key (self test)', () => {
    expect(keyRefs("t('no.such.key')").keys).toEqual(['no.such.key']);
    expect('no.such.key' in EN).toBe(false);
  });
});

describe('error codes', () => {
  it('each error code of internal/ipc/wire has a text', () => {
    const dir = join(__dirname, '..', '..', 'internal', 'ipc', 'wire');
    const codes = readdirSync(dir)
      .filter((f) => f.endsWith('.go') && !f.endsWith('_test.go'))
      .flatMap((f) => [...readFileSync(join(dir, f), 'utf8').matchAll(/\bCode\w+\s*=\s*"([a-z_]+)"/g)].map((m) => m[1]));
    expect(codes.length).toBeGreaterThan(10);
    for (const c of codes) expect('err.' + c in EN && 'err.' + c in TR, c).toBe(true);
  });
});

describe('plural forms (tn)', () => {
  it('uses the singular for one and the plural for other counts in English', async () => {
    const { setLang, tn, t } = await import('../src/i18n');
    setLang('en');
    expect(tn('unit.n.minutes', 1)).toBe('1 minute');
    expect(tn('unit.n.minutes', 2)).toBe('2 minutes');
    expect(tn('unit.n.minutes', 0)).toBe('0 minutes');
    expect(tn('unit.n.months', 1)).toBe('1 month');
    expect(tn('unit.n.points', 1)).toBe('1 point');
    expect(tn('unit.n.minutes', '')).toBe(' minutes');
    expect(t('policy.upsoff.text', { delay: tn('unit.n.minutes', 1), restore: tn('unit.n.minutes', 1) })).not.toMatch(/\b1 minutes\b/);
  });
  it('uses the Turkish form (no plural after a number)', async () => {
    const { setLang, tn } = await import('../src/i18n');
    setLang('tr');
    expect(tn('unit.n.minutes', 1)).toBe('1 dakika');
    expect(tn('unit.n.minutes', 5)).toBe('5 dakika');
    expect(tn('unit.n.months', 13)).toBe('13 ay');
    setLang('en');
  });
  it('has the one and other form of each unit.n key in both languages', () => {
    for (const d of [EN, TR]) {
      const bases = new Set(Object.keys(d).filter((k) => k.startsWith('unit.n.')).map((k) => k.replace(/\.(one|other)$/, '')));
      for (const b of bases) {
        expect(d[b + '.one'], b).toContain('{n}');
        expect(d[b + '.other'], b).toContain('{n}');
      }
    }
  });
});

describe('audit log text', () => {
  it('translates the actor, the action and the result and keeps unknown codes', async () => {
    const { setLang } = await import('../src/i18n');
    const { auditText } = await import('../src/screens/security');
    setLang('en');
    expect(auditText('actor', 'gui')).toBe('GUI');
    expect(auditText('action', 'settings_set')).toBe('Setting changed');
    expect(auditText('result', 'not verified')).toBe('Not confirmed');
    expect(auditText('result', 'TEST_PASSED')).toBe('Test passed');
    expect(auditText('action', 'new_future_action')).toBe('new_future_action');
    setLang('tr');
    expect(auditText('actor', 'system')).toBe('Sistem');
    expect(auditText('action', 'pin_set')).toBe('PIN ayarlandı');
    expect(auditText('result', 'failure')).toBe('Başarısız');
    setLang('en');
  });
  it('translates the target and keeps unknown targets', async () => {
    const { setLang } = await import('../src/i18n');
    const { auditTarget } = await import('../src/screens/security');
    setLang('en');
    expect(auditTarget('ui.language')).toBe('Language');
    expect(auditTarget('test.10s')).toBe('UPS test 10 seconds');
    expect(auditTarget('vault')).toBe('Vault');
    expect(auditTarget('policy.countdown_seconds')).not.toBe('policy.countdown_seconds');
    expect(auditTarget('123456789')).toBe('123456789');
    expect(auditTarget('telegram.bot_token')).toBe('telegram.bot_token');
    setLang('tr');
    expect(auditTarget('ui.language')).toBe('Dil');
    expect(auditTarget('device.transport')).toBe('Bağlantı türü');
    expect(auditTarget('beeper')).toBe('UPS sesli uyarısı');
    setLang('en');
  });
  it('has a target name for each setting key and UPS function of the Go code', () => {
    const root = join(__dirname, '..', '..', 'internal');
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.go') && !f.endsWith('_test.go'));
    const keys = new Set<string>(['vault', 'vltd', 'pin', 'policy', 'os', 'audit', 'serial', 'email', 'telegram', 'desktop']);
    for (const f of files) {
      const src = readFileSync(join(root, f), 'utf8');
      for (const m of src.matchAll(/\bSetting\w+\s*=\s*"([a-z_.]+)"/g)) keys.add(m[1]);
      for (const m of src.matchAll(/\bFunc\w+\s+Func\s*=\s*"([a-z0-9_.]+)"/g)) keys.add(m[1]);
    }
    const missing: string[] = [];
    for (const k of keys) {
      if (k.startsWith('policy.') || k.endsWith('.set') || k === 'settings.list') continue; // policy fields; IPC method names
      const slug = 'audit.t.' + k.replace(/[^A-Za-z0-9_]+/g, '_');
      if (!(en as Record<string, string>)[slug] || !(tr as Record<string, string>)[slug]) missing.push(k);
    }
    expect(missing).toEqual([]);
  });
  it('has a text for each action and result that vltd writes to the audit log', () => {
    // Snake case codes in the audit calls of the Go code. Some are keys or reasons of
    // the details map, not actions or results.
    const details = new Set(['block_until', 'failures_in_window', 'new_dek', 'no_send', 'wanted_on', 'window_seconds', 'confirmation text', 'not elevated', 'token format', 'vault locked']);
    const root = join(__dirname, '..', '..', 'internal');
    const files = (readdirSync(root, { recursive: true }) as string[]).filter((f) => f.endsWith('.go') && !f.endsWith('_test.go'));
    const codes = new Set<string>();
    for (const f of files)
      for (const line of readFileSync(join(root, f), 'utf8').split('\n'))
        if (/\b[rR]ecord\((ctx|context)/.test(line)) for (const m of line.matchAll(/"([a-z]+_[a-z_]+|[a-z]+ [a-z]+)"/g)) codes.add(m[1]);
    const missing: string[] = [];
    for (const c of codes) {
      if (details.has(c)) continue;
      const slug = c.replace(/[^A-Za-z0-9_]+/g, '_');
      if (!(('audit.a.' + slug) in EN || ('audit.r.' + slug) in EN || ('audit.actor.' + slug) in EN)) missing.push(c);
    }
    expect(codes.size).toBeGreaterThan(30);
    expect(missing).toEqual([]);
  });
});
