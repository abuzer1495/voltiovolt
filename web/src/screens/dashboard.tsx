// SPDX-License-Identifier: AGPL-3.0-or-later
// Dashboard (TASK 03-00-00-004 step 1): mode, values, the last 10 Events.
import { CommLostHelp } from '../commhelp';
import type { StatusPush, VltEvent } from '../api';
import { Badge } from '../components';
import { DASH, time, value } from '../format';
import { has, t } from '../i18n';
import { app } from '../state';
import { useStore } from '../store';
import { health } from './simple';

export type Mode = 'mains' | 'battery' | 'bypass' | 'fault' | 'comm_lost' | 'unknown';

/**
 * modeOf returns the UPS mode of a status push. 'unknown' is the start:
 * no status push yet, or vltd looks for the UPS ("detecting"). The GUI
 * shows "Looking for the UPS …" for it, not "No data" (usability test
 * u13, finding 17).
 */
export function modeOf(s: StatusPush | null): Mode {
  if (!s) return 'unknown';
  // "detecting": vltd looks for the UPS (start); there are no values yet.
  if (s.device?.state === 'detecting' && !s.ups?.comm_lost) return 'unknown';
  if (s.device?.state !== 'connected' || s.ups?.comm_lost) return 'comm_lost';
  const active = s.ups?.active ?? [];
  if (active.includes('UPS_FAULT')) return 'fault';
  if (active.includes('BYPASS_ACTIVE')) return 'bypass';
  if (s.ups?.on_battery) return 'battery';
  return 'mains';
}

const MODE_ICON: Record<Mode, string> = {
  mains: '⏻',
  battery: '▮',
  bypass: '↷',
  fault: '⚠',
  comm_lost: '⨯',
  unknown: '⌛',
};
const MODE_KIND: Record<Mode, 'ok' | 'warn' | 'crit' | 'info'> = {
  mains: 'ok',
  battery: 'warn',
  bypass: 'warn',
  fault: 'crit',
  comm_lost: 'crit',
  unknown: 'info',
};

// The mode line already shows these states. The alarm banner shows only
// the other conditions.
const MODE_REASONS = new Set(['health.on_battery', 'health.comm_lost', 'health.detecting', 'health.bypass', 'health.fault', 'health.good.sentence', 'health.countdown']);

/**
 * AlarmBanner shows the active WARNING and CRITICAL conditions that the
 * mode line does not show, for example an overload or a high temperature
 * while the UPS is on mains power (usability test u13, finding 16). The
 * rules are the same as the status card of Simple mode (health()).
 */
export function AlarmBanner({ s }: { s: StatusPush | null }) {
  const h = health(s, null);
  const reasons = h.reasons.filter((r) => !MODE_REASONS.has(r.key));
  if (h.level === 'good' || reasons.length === 0) return null;
  const crit = h.level === 'problem';
  return (
    <div class={'banner ' + (crit ? 'banner-crit' : 'banner-warn')} role="alert" id="dash-alarm">
      <span aria-hidden="true" class="banner-icon">{crit ? '⛔' : '⚠'}</span>
      <div>
        <strong>{t(crit ? 'dash.alarm.problem' : 'dash.alarm.attention')}</strong>
        <ul class="banner-list">
          {reasons.map((r) => <li>{t(r.key, r.vars)}</li>)}
        </ul>
      </div>
    </div>
  );
}

export function ModeView({ mode }: { mode: Mode }) {
  return (
    <div class={'mode mode-' + MODE_KIND[mode]} role="status" aria-live="polite">
      <span class="mode-icon" aria-hidden="true">{MODE_ICON[mode]}</span>
      <span class="mode-text">{t('mode.' + mode)}</span>
    </div>
  );
}

// note: a text next to the value. battery.charge_estimate is calculated by
// VLT from the Q1 battery voltage (VLT-IS-006 TASK 03-00-00-003 step 8).
const ROWS: { key: string; name: string; digits: number; note?: string }[] = [
  { key: 'dash.input_voltage', name: 'input.voltage', digits: 1 },
  { key: 'dash.input_frequency', name: 'input.frequency', digits: 1 },
  { key: 'dash.output_voltage', name: 'output.voltage', digits: 1 },
  { key: 'dash.output_frequency', name: 'output.frequency', digits: 1 },
  { key: 'dash.output_current', name: 'output.current', digits: 1 },
  { key: 'dash.load', name: 'load.percent', digits: 0 },
  { key: 'dash.battery_voltage', name: 'battery.voltage', digits: 1 },
  { key: 'dash.battery_charge', name: 'battery.charge', digits: 0 },
  { key: 'dash.battery_charge_estimate', name: 'battery.charge_estimate', digits: 0, note: 'dash.estimate' },
  { key: 'dash.runtime', name: 'battery.runtime', digits: 0 },
  { key: 'dash.temperature', name: 'ups.temperature', digits: 1 },
];

/**
 * liveValues returns the measurements of a status push. While the
 * communication with the UPS is lost, the last values are not current:
 * none are returned (GUI row 12).
 */
export function liveValues(s: StatusPush | null): StatusPush['measurements'] {
  if (!s || modeOf(s) === 'comm_lost') return {};
  return s.measurements ?? {};
}

/** PER_CELL_MAX_V: a battery voltage below this is the voltage of one
 * cell (on-line Megatec UPS models report it so in Q1); a battery block
 * is about 12 V. */
export const PER_CELL_MAX_V = 5;

/**
 * shownRows are the value rows (usability test u13, finding 30: the
 * wizard showed "Battery charge" twice, the reported charge and the
 * estimate, both with the same name). The estimate is shown only when
 * the UPS does not report the charge, so there is one charge row.
 */
export function shownRows(m: StatusPush['measurements']): typeof ROWS {
  return ROWS.filter((r) => r.name !== 'battery.charge' || !m['battery.charge_estimate'] || m['battery.charge'])
    .filter((r) => r.name !== 'battery.charge_estimate' || (!m['battery.charge'] && m['battery.charge_estimate']));
}

/**
 * runtimeMissing tells that the UPS is connected and gives values, but no
 * runtime (many Megatec UPS models do not report it). Usability test u13,
 * finding 28: the Runtime value was "—" without an explanation.
 */
export function runtimeMissing(s: StatusPush | null): boolean {
  if (!s || modeOf(s) === 'comm_lost' || s.device?.state !== 'connected') return false;
  const m = s.measurements ?? {};
  return Object.keys(m).length > 0 && !m['battery.runtime'];
}

export function Values({ s }: { s: StatusPush | null }) {
  const noRuntime = runtimeMissing(s);
  const m = liveValues(s);
  const bv = m['battery.voltage']?.value;
  const perCell = bv !== undefined && bv > 0 && bv < PER_CELL_MAX_V;
  return (
    <>
      {s && modeOf(s) === 'comm_lost' ? (
        <p class="small stale" role="note">
          {t('dash.stale')}
        </p>
      ) : null}
      {s && modeOf(s) === 'comm_lost' ? <CommLostHelp s={s} /> : null}
      <dl class="values">
        {shownRows(m).map((r) => (
          <div class="value">
            <dt>{t(r.key)}</dt>
            <dd title={r.name === 'battery.runtime' && noRuntime ? t('dash.runtime.none') : undefined}>
              {value(m[r.name], r.name === 'battery.voltage' && perCell ? 2 : r.digits, r.name === 'battery.runtime' ? t('unit.min') : undefined)}
              {r.note && m[r.name] ? <span class="small"> ({t(r.note)})</span> : null}
              {r.name === 'battery.voltage' && perCell ? <span class="small per-cell" title={t('dash.per_cell.help')}> ({t('dash.per_cell')})</span> : null}
              {r.name === 'battery.runtime' && noRuntime ? <span class="small runtime-none"> ({t('dash.runtime.none')})</span> : null}
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}

export function sevIcon(sev: string): string {
  return sev === 'CRITICAL' ? '⛔' : sev === 'WARNING' ? '⚠' : 'ℹ';
}

/** eventTypeText is the plain-language name of an Event type (plain.*
 * keys), for example "Power failure: on battery" for ON_BATTERY. An
 * unknown type shows the code. */
export function eventTypeText(type: string): string {
  const key = 'plain.' + type;
  const s = t(key);
  return s === key ? type : s;
}

/** eventTypeTip is the tooltip of an Event type: a short description in
 * plain language (event.type.d.* keys). It never shows the raw code. An
 * unknown type has no tooltip. */
export function eventTypeTip(type: string): string | undefined {
  const key = 'event.type.d.' + type;
  return has(key) ? t(key) : undefined;
}

/**
 * eventTitle is the type text of an Event row. The end of a condition has
 * "ended" in the title, for example "UPS too hot: ended" (usability test
 * u18, K18: the row "INFO UPS too hot — cleared" read as if the UPS was
 * too hot again).
 */
export function eventTitle(e: VltEvent): string {
  const title = eventTypeText(e.type);
  return e.data?.active === false ? t('plain.ended', { title }) : title;
}

/**
 * endedEvents gives the Events of list with "active": true that a newer
 * Event of list ends: the clear of the same type ("active": false), a new
 * start of the same type, or ONLINE for ON_BATTERY. Usability test u18,
 * H7: the row "Power failure: on battery" stayed "active" after the mains
 * power came back.
 */
export function endedEvents(list: VltEvent[]): Set<VltEvent> {
  const out = new Set<VltEvent>();
  for (const e of list) {
    if (e.data?.active !== true) continue;
    const t0 = Date.parse(e.ts);
    const ends = (x: VltEvent): boolean => {
      if (x === e) return false;
      const t1 = Date.parse(x.ts);
      if (Number.isNaN(t0) || Number.isNaN(t1) || t1 < t0) return false;
      if (e.type === 'ON_BATTERY' && x.type === 'ONLINE') return true;
      if (x.type !== e.type) return false;
      return x.data?.active === false || (x.data?.active === true && t1 > t0);
    };
    if (list.some(ends)) out.add(e);
  }
  return out;
}

/** eventState is the text of the State column of an Event row. */
export function eventState(e: VltEvent, ended = false): string {
  const active = e.data?.active;
  if (active === true) return ended ? t('event.ended') : t('event.active');
  return active === false ? t('event.cleared') : DASH;
}

export function EventRow({ e, ended = false }: { e: VltEvent; ended?: boolean }) {
  return (
    <tr>
      <td>{time(e.ts)}</td>
      <td>
        <span aria-hidden="true">{sevIcon(e.severity)}</span> {t('sev.' + e.severity)}
      </td>
      <td title={eventTypeTip(e.type)}>{eventTitle(e)}{e.demo || e.data?.demo ? ' (' + t('event.demo') + ')' : ''}</td>
      <td>{eventState(e, ended)}</td>
    </tr>
  );
}

/** EventTable shows list. all (default: list) is used to find the ended Events. */
export function EventTable({ list, caption, all }: { list: VltEvent[]; caption: string; all?: VltEvent[] }) {
  const ended = endedEvents(all ?? list);
  return (
    <table class="table">
      <caption>{caption}</caption>
      <thead>
        <tr>
          <th scope="col">{t('event.time')}</th>
          <th scope="col">{t('event.severity')}</th>
          <th scope="col" title={t('event.type.tip')}>{t('event.type')}</th>
          <th scope="col">{t('event.state')}</th>
        </tr>
      </thead>
      <tbody>
        {list.length === 0 ? (
          <tr>
            <td colSpan={4}>{t('event.none')}</td>
          </tr>
        ) : (
          list.map((e) => <EventRow e={e} ended={ended.has(e)} />)
        )}
      </tbody>
    </table>
  );
}

export function Dashboard() {
  const s = useStore(app);
  const mode = modeOf(s.status);
  return (
    <div class="screen">
      <h2>{t('nav.dashboard')}</h2>
      <ModeView mode={mode} />
      <AlarmBanner s={s.status} />
      <section class="card" aria-labelledby="values-title">
        <h3 id="values-title">{t('dash.values')}</h3>
        <Values s={s.status} />
        <p class="small">
          {t('dash.policy')}{' '}
          {s.status ? (
            s.status.policy_active ? <Badge kind="ok" icon="✓" text={t('policy.active')} /> : <Badge kind="warn" icon="○" text={t('policy.inactive')} />
          ) : (
            DASH
          )}
        </p>
      </section>
      <section class="card">
        <EventTable list={s.events.slice(0, 10)} caption={t('dash.events')} />
      </section>
    </div>
  );
}
