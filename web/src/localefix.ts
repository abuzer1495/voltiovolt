// SPDX-License-Identifier: AGPL-3.0-or-later
// A POSIX locale such as "C" or "C.UTF-8" gives the WebView a language
// that is not a BCP 47 tag ("c"). uPlot runs
// new Intl.NumberFormat(navigator.language) when its module is loaded:
// the RangeError stops the whole front end and the window stays empty.
// This module is imported first by main.tsx, before uPlot. With a bad
// language it uses "en-US": navigator.language and the Intl formatters.

/** FALLBACK is the locale used for a language that is not a valid tag. */
export const FALLBACK = 'en-US';

/** validLocale reports whether l is a valid BCP 47 language tag. */
export function validLocale(l: unknown): boolean {
  if (typeof l !== 'string' || l === '') return false;
  try {
    Intl.getCanonicalLocales(l);
    return true;
  } catch {
    return false;
  }
}

/** badLocales reports whether a locales argument of Intl has a bad tag. */
function badLocales(arg: unknown): boolean {
  if (arg === undefined) return true; // the default locale of the engine
  if (Array.isArray(arg)) return arg.some((l) => !validLocale(l));
  return typeof arg === 'string' && !validLocale(arg);
}

/** guard returns C; a RangeError for a bad locale is retried with FALLBACK. */
function guard<T extends object>(C: T): T {
  const retry = (f: (args: unknown[]) => unknown, args: unknown[]): unknown => {
    try {
      return f(args);
    } catch (e) {
      if (!(e instanceof RangeError) || !badLocales(args[0])) throw e;
      return f([FALLBACK, ...args.slice(1)]);
    }
  };
  return new Proxy(C, {
    construct: (target, args, nt) => retry((a) => Reflect.construct(target as never, a, nt), args) as object,
    apply: (target, self, args) => retry((a) => Reflect.apply(target as never, self, a), args),
  });
}

const FORMATTERS = ['NumberFormat', 'DateTimeFormat', 'Collator', 'PluralRules', 'RelativeTimeFormat', 'ListFormat'] as const;

/**
 * installLocaleFix checks the language of nav. A bad language is
 * replaced with FALLBACK, and the Intl formatters of intl retry a bad
 * locale with FALLBACK. It returns true when a change was needed.
 */
export function installLocaleFix(nav: Navigator | undefined, intl: typeof Intl): boolean {
  const lang = nav?.language;
  let fixed = false;
  if (nav && lang !== undefined && !validLocale(lang)) {
    const langs = (nav.languages ?? []).filter(validLocale);
    Object.defineProperty(nav, 'language', { configurable: true, get: () => FALLBACK });
    Object.defineProperty(nav, 'languages', { configurable: true, get: () => (langs.length ? langs : [FALLBACK]) });
    fixed = true;
  }
  let defaultBad = false;
  try {
    new intl.NumberFormat();
    new intl.DateTimeFormat();
  } catch (e) {
    defaultBad = e instanceof RangeError;
  }
  if (fixed || defaultBad) {
    const rec = intl as unknown as Record<string, object | undefined>;
    for (const name of FORMATTERS) {
      const C = rec[name];
      if (C) rec[name] = guard(C);
    }
    fixed = true;
  }
  return fixed;
}

installLocaleFix(typeof navigator === 'undefined' ? undefined : navigator, Intl);
