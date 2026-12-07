// SPDX-License-Identifier: AGPL-3.0-or-later
// GUI with a POSIX locale (LANG=C): the WebView language "c" is not a
// BCP 47 tag, and uPlot's new Intl.NumberFormat(navigator.language)
// stopped the whole front end. localefix uses "en-US" instead.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FALLBACK, installLocaleFix, validLocale } from '../src/localefix';

function fakeIntl(): typeof Intl {
  const o: Record<string, unknown> = {};
  for (const n of ['NumberFormat', 'DateTimeFormat', 'Collator', 'PluralRules', 'RelativeTimeFormat', 'ListFormat', 'getCanonicalLocales'])
    o[n] = (Intl as unknown as Record<string, unknown>)[n];
  return o as unknown as typeof Intl;
}

describe('locale fix', () => {
  it('knows the bad tags', () => {
    for (const l of ['c', 'C', 'C.UTF-8', 'POSIX.utf8', '', undefined]) expect(validLocale(l), String(l)).toBe(false);
    for (const l of ['en-US', 'tr-TR', 'tr', 'en']) expect(validLocale(l), l).toBe(true);
    expect(() => new Intl.NumberFormat('c')).toThrow(RangeError);
  });
  it('replaces a bad navigator language, and the formatters work', () => {
    const nav = { language: 'c', languages: ['c'] } as unknown as Navigator;
    const intl = fakeIntl();
    expect(installLocaleFix(nav, intl)).toBe(true);
    expect(nav.language).toBe(FALLBACK);
    expect(nav.languages).toEqual([FALLBACK]);
    // What uPlot does when its module is loaded.
    const f = new intl.NumberFormat(nav.language);
    expect(f.format(1234.5)).toBe('1,234.5');
    // A bad tag given directly is retried with en-US.
    expect(new intl.NumberFormat('c').resolvedOptions().locale).toBe(FALLBACK);
    expect(new intl.DateTimeFormat(['C.UTF-8']).resolvedOptions().locale).toBe(FALLBACK);
    expect(intl.NumberFormat('c').format(2)).toBe('2');
    expect(new intl.NumberFormat('tr-TR').format(1234.5)).toBe('1.234,5');
    expect(new intl.NumberFormat('en') instanceof Intl.NumberFormat).toBe(true);
    // Other RangeErrors are not hidden.
    expect(() => new intl.NumberFormat('en-US', { style: 'bad' as never })).toThrow(RangeError);
    expect(typeof intl.NumberFormat.supportedLocalesOf).toBe('function');
  });
  it('does not change a good language', () => {
    const nav = { language: 'tr-TR', languages: ['tr-TR', 'en'] } as unknown as Navigator;
    const intl = fakeIntl();
    const nf = intl.NumberFormat;
    expect(installLocaleFix(nav, intl)).toBe(false);
    expect(nav.language).toBe('tr-TR');
    expect(intl.NumberFormat).toBe(nf);
  });
  it('is the first import of main.tsx, before uPlot', () => {
    const src = readFileSync(join(__dirname, '../src/main.tsx'), 'utf8');
    const imports = [...src.matchAll(/^import .*$/gm)].map((m) => m[0]);
    expect(imports[0]).toBe("import './localefix';");
  });
});
