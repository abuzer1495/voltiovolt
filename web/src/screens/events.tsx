// SPDX-License-Identifier: AGPL-3.0-or-later
// Events screen (TASK 03-00-00-005 step 3): paging, filter by severity and
// type, and (usability test u13, finding 20) by date and by a text.
import { useEffect, useState } from 'preact/hooks';
import { api, errorCode, type VltEvent } from '../api';
import { errText } from '../components';
import { t } from '../i18n';
import { EventTable, endedEvents, eventState, eventTypeText, eventTypeTip } from './dashboard';

export const PAGE = 50;

/** localDay is the local date of a time as YYYY-MM-DD ("" if not valid). */
export function localDay(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * filterEvents gives the Events that match all filters: the severity, the
 * type, the local date range from..to (YYYY-MM-DD, both included, "" = no
 * limit) and a text. The text is found in the plain type name, the type
 * code, the severity name and the state, without case.
 */
export function filterEvents(list: VltEvent[], sev: string, type: string, from = '', to = '', text = ''): VltEvent[] {
  const q = text.trim().toLocaleLowerCase();
  const ended = q ? endedEvents(list) : new Set<VltEvent>();
  return list.filter((e) => {
    if (sev !== '' && e.severity !== sev) return false;
    if (type !== '' && e.type !== type) return false;
    if (from || to) {
      const day = localDay(e.ts);
      if (from && day < from) return false;
      if (to && day > to) return false;
    }
    if (q) {
      const state = e.data?.active === undefined ? '' : eventState(e, ended.has(e));
      const hay = [eventTypeText(e.type), e.type, t('sev.' + e.severity), e.severity, state].join(' ').toLocaleLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function Events() {
  const [list, setList] = useState<VltEvent[]>([]);
  const [next, setNext] = useState(0);
  const [done, setDone] = useState(false);
  const [sev, setSev] = useState('');
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [showDemo, setShowDemo] = useState(false);
  async function load(before: number, reset: boolean, demo = showDemo) {
    try {
      const p = await api.events(before, PAGE, demo);
      const evs = p.events ?? [];
      setList((old) => (reset ? evs : [...old, ...evs]));
      setNext(p.next);
      setDone(!p.next);
    } catch (e) {
      setErr(errText(errorCode(e)));
    }
  }
  useEffect(() => {
    void load(0, true, showDemo);
  }, [showDemo]);
  const types = [...new Set(list.map((e) => e.type))].sort();
  const shown = filterEvents(list, sev, type, from, to, text);
  return (
    <div class="screen">
      <h2>{t('nav.events')}</h2>
      <div class="row filters">
        <label for="ev-sev">{t('event.severity')}</label>
        <select id="ev-sev" value={sev} onChange={(e) => setSev((e.target as HTMLSelectElement).value)}>
          <option value="">{t('common.all')}</option>
          <option value="INFO">{t('sev.INFO')}</option>
          <option value="WARNING">{t('sev.WARNING')}</option>
          <option value="CRITICAL">{t('sev.CRITICAL')}</option>
        </select>
        <label for="ev-type">{t('event.type')}</label>
        <select id="ev-type" value={type} title={(type && eventTypeTip(type)) || t('event.type.tip')} onChange={(e) => setType((e.target as HTMLSelectElement).value)}>
          <option value="">{t('common.all')}</option>
          {types.map((x) => <option value={x} title={eventTypeTip(x)}>{eventTypeText(x)}</option>)}
        </select>
        <label for="ev-from">{t('events.from')}</label>
        <input id="ev-from" type="date" value={from} max={to || undefined} onInput={(e) => setFrom((e.target as HTMLInputElement).value)} />
        <label for="ev-to">{t('events.to')}</label>
        <input id="ev-to" type="date" value={to} min={from || undefined} onInput={(e) => setTo((e.target as HTMLInputElement).value)} />
        <label for="ev-text">{t('events.search')}</label>
        <input id="ev-text" type="search" value={text} placeholder={t('events.search.placeholder')} onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        {from || to || text ? (
          <button type="button" onClick={() => { setFrom(''); setTo(''); setText(''); }}>{t('events.clear')}</button>
        ) : null}
        <label class="check" for="ev-demo">
          <input id="ev-demo" type="checkbox" checked={showDemo} onChange={(e) => setShowDemo((e.target as HTMLInputElement).checked)} />
          {t('events.show_demo')}
        </label>
        <button type="button" onClick={() => void load(0, true, showDemo)}>{t('common.refresh')}</button>
      </div>
      {err ? <p role="alert" class="msg msg-error">{err}</p> : null}
      <p role="status">{t('events.count', { shown: shown.length, loaded: list.length })}</p>
      <EventTable list={shown} all={list} caption={t('nav.events')} />
      <button type="button" disabled={done} onClick={() => void load(next, false)}>{t(done ? 'events.end' : 'events.more')}</button>
    </div>
  );
}
