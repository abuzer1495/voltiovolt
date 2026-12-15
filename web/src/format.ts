// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Point } from './api';
import { lang } from './i18n';

/** DASH is the text of a value with no data (not zero). */
export const DASH = '—';

export function num(v: number | undefined | null, digits = 1): string {
  if (v === undefined || v === null || Number.isNaN(v)) return DASH;
  return v.toLocaleString(lang() === 'tr' ? 'tr-TR' : 'en-GB', { maximumFractionDigits: digits, minimumFractionDigits: 0 });
}

/** value formats a Measurement with its unit, or DASH if there is no data. */
export function value(p: Point | undefined, digits = 1, unit?: string): string {
  if (!p) return DASH;
  const n = num(p.value, digits);
  return n === DASH ? DASH : `${n} ${unit ?? p.unit}`;
}

function locale(): string {
  return lang() === 'tr' ? 'tr-TR' : 'en-GB';
}

/**
 * axisTime is the text of a time axis tick (seconds since 1970) in the
 * local time of the computer, always with a 24 hour clock: "13:05" (with
 * the seconds when the ticks are less than 1 minute apart), or the day
 * "14.12" / "14/12" when the ticks are 1 day or more apart. Usability test
 * u18, K12: the chart showed "12/14/26 12:53am" next to the 24 hour
 * times of the tables.
 */
export function axisTime(sec: number, incr: number): string {
  const d = new Date(sec * 1000);
  if (Number.isNaN(d.getTime())) return '';
  if (incr >= 86400) {
    // The same order as the dates of the tables (14.12.2026 / 14/12/2026).
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return lang() === 'tr' ? dd + '.' + mm : dd + '/' + mm;
  }
  const o: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  if (incr < 60) o.second = '2-digit';
  return d.toLocaleTimeString(locale(), o);
}

export function time(ts: string | undefined): string {
  if (!ts) return DASH;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return DASH;
  return d.toLocaleString(locale());
}
