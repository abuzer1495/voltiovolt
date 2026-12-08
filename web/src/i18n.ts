// SPDX-License-Identifier: AGPL-3.0-or-later
// All user text is in i18n/en.json and i18n/tr.json (TASK 03-00-00-008).
import { useEffect, useState } from 'preact/hooks';
import en from '../i18n/en.json';
import tr from '../i18n/tr.json';

export type Lang = 'en' | 'tr';

export const dictionaries: Record<Lang, Record<string, string>> = { en, tr };

/** osLang is the OS language if it is Turkish, else English. */
export function osLang(): Lang {
  const l = (typeof navigator !== 'undefined' && navigator.language) || '';
  return l.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}

let current: Lang = osLang();
const listeners = new Set<() => void>();

export function lang(): Lang {
  return current;
}

export function setLang(l: Lang): void {
  if (l === current) return;
  current = l;
  if (typeof document !== 'undefined') document.documentElement.lang = l;
  listeners.forEach((f) => f());
}

/** t returns the text of key with {name} values replaced. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let s = dictionaries[current][key] ?? dictionaries.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(String(v));
  }
  return s;
}

/**
 * tn returns a count with its word in the plural form of the current
 * language: key.one or key.other (Intl.PluralRules), with {n} replaced.
 * For example tn('unit.n.minutes', 1) is "1 minute" and
 * tn('unit.n.minutes', 5) is "5 minutes". A value that is not a number
 * uses key.other.
 */
export function tn(key: string, n: number | string): string {
  const v = typeof n === 'number' ? n : Number(String(n).trim());
  let form = 'other';
  if (String(n).trim() !== '' && Number.isFinite(v)) {
    try {
      form = new Intl.PluralRules(current).select(v);
    } catch {
      form = v === 1 ? 'one' : 'other';
    }
  }
  const k = key + '.' + form;
  const has = dictionaries[current][k] !== undefined || dictionaries.en[k] !== undefined;
  return t(has ? k : key + '.other', { n: String(n) });
}

/** has tells if key has a text in the current language or in English. */
export function has(key: string): boolean {
  return dictionaries[current][key] !== undefined || dictionaries.en[key] !== undefined;
}

/** useLang renders the component again after a language change. */
export function useLang(): Lang {
  const [, setN] = useState(0);
  useEffect(() => {
    const f = () => setN((n) => n + 1);
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return current;
}

/** onLangChange calls f after each language change. */
export function onLangChange(f: () => void): () => void {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
