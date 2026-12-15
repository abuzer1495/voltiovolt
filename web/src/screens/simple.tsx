// SPDX-License-Identifier: AGPL-3.0-or-later
// Simple mode (VLT-IS-011 TASK 03-00-00-003, OD-53): one screen with a large
// status card, tiles, the automatic shutdown, a 1 h live chart, the last 3
// Events in plain language and a small settings panel. It has no elevated
// settings. The countdown banner with Cancel is the same as in Expert mode.
import { CommLostHelp } from '../commhelp';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Countdown, PolicyInfo, StatusPush, VltEvent } from '../api';
import { DASH, num, time, value } from '../format';
import { t, tn } from '../i18n';
import { modeLocked, setMode, ui, type UIMode } from '../mode';
import { reveal } from '../reveal';
import { app } from '../state';
import { useStore } from '../store';
import { LanguageSettings } from './general';
import { History } from './history';
import { ScaleChoice } from './scalechoice';
import { batteryReason } from './battery';
import { liveValues, runtimeMissing } from './dashboard';
import { startWizard } from './wizard';
import { eventTypeText } from './dashboard';

export type Health = 'good' | 'attention' | 'problem';

export interface HealthReason {
  key: string;
  vars?: Record<string, string | number>;
}

export interface HealthInfo {
  level: Health;
  reasons: HealthReason[];
}

/** LOAD_ATTENTION and the other limits are the rules of TASK 03-00-00-003. */
export const LOAD_ATTENTION = 90;
export const LOAD_PROBLEM = 100;
export const TEMP_ATTENTION = 45;
/**
 * INPUT_LOW and INPUT_HIGH: the mains voltage is low or high when it is
 * less than 85 % or more than 115 % of the output voltage of the UPS on
 * mains power. The UPS then corrects the voltage (usability test u18,
 * K19: 180 V input showed "Everything is fine"). The output voltage is
 * the reference, so the rule is the same for 230 V and 120 V countries.
 */
export const INPUT_LOW = 0.85;
export const INPUT_HIGH = 1.15;
/** MAINS_BACK_MS is how long the card tells that the mains power is back. */
export const MAINS_BACK_MS = 10 * 60_000;

/**
 * health is the state of the large status card.
 * - Good: mains power, no WARNING or CRITICAL condition active.
 * - Attention: on battery, AVR, bypass, load >= 90 %, temperature >= 45 °C,
 *   communication lost (and the other WARNING conditions).
 * - Problem: battery low, UPS fault, overload >= 100 %, over temperature,
 *   a shutdown countdown, the UPS shutdown, BATTERY_REPLACE (VLT-IS-012).
 */
export function health(s: StatusPush | null, cd: Countdown | null): HealthInfo {
  const problem: HealthReason[] = [];
  const attention: HealthReason[] = [];
  if (cd?.active) problem.push({ key: 'health.countdown' });
  if (!s || (s.device?.state === 'detecting' && !s.ups?.comm_lost)) {
    // At the start (also in Demo) vltd first looks for the UPS, and the
    // first status push can come a few seconds after the connection to
    // vltd. This is not a lost link: the first values come in a few
    // seconds (usability test u13, finding 17).
    attention.push({ key: 'health.detecting' });
    return { level: problem.length ? 'problem' : 'attention', reasons: [...problem, ...attention] };
  }
  if (!s || s.device?.state !== 'connected' || s.ups?.comm_lost) {
    attention.push({ key: 'health.comm_lost' });
    return { level: problem.length ? 'problem' : 'attention', reasons: [...problem, ...attention] };
  }
  const active = new Set(s.ups?.active ?? []);
  const m = s.measurements ?? {};
  const load = m['load.percent']?.value;
  const temp = m['ups.temperature']?.value;
  if (s.ups?.low_battery || active.has('LOW_BATTERY')) problem.push({ key: 'health.low_battery' });
  if (active.has('UPS_FAULT')) problem.push({ key: 'health.fault' });
  if (active.has('OVERLOAD') || (load !== undefined && load >= LOAD_PROBLEM)) problem.push({ key: 'health.overload', vars: { n: num(load, 0) } });
  if (active.has('OVER_TEMPERATURE')) problem.push({ key: 'health.over_temp', vars: { n: num(temp, 0) } });
  if (active.has('UPS_SHUTDOWN_ACTIVE')) problem.push({ key: 'health.ups_shutdown' });
  // VLT-IS-012 TASK 03-00-00-004 step 4: BATTERY_REPLACE gives "Problem".
  if (active.has('BATTERY_REPLACE')) problem.push({ key: 'health.battery_replace', vars: { reason: batteryReason(s.ups?.battery) } });
  if (s.ups?.on_battery || active.has('ON_BATTERY')) attention.push({ key: 'health.on_battery' });
  if (active.has('AVR_ACTIVE')) attention.push({ key: 'health.avr' });
  if (active.has('BYPASS_ACTIVE')) attention.push({ key: 'health.bypass' });
  if (load !== undefined && load >= LOAD_ATTENTION && load < LOAD_PROBLEM && !active.has('OVERLOAD')) attention.push({ key: 'health.load_high', vars: { n: num(load, 0) } });
  if (temp !== undefined && temp >= TEMP_ATTENTION && !active.has('OVER_TEMPERATURE')) attention.push({ key: 'health.temp_high', vars: { n: num(temp, 0) } });
  if (active.has('RUNTIME_LOW')) attention.push({ key: 'health.runtime_low' });
  const vin = m['input.voltage']?.value;
  const vout = m['output.voltage']?.value;
  if (!s.ups?.on_battery && !active.has('ON_BATTERY') && !active.has('AVR_ACTIVE') && vin !== undefined && vout !== undefined && vout > 0 && vin > 0) {
    if (vin < vout * INPUT_LOW) attention.push({ key: 'health.input_low', vars: { n: num(vin, 0) } });
    else if (vin > vout * INPUT_HIGH) attention.push({ key: 'health.input_high', vars: { n: num(vin, 0) } });
  }
  if (problem.length) return { level: 'problem', reasons: [...problem, ...attention] };
  if (attention.length) return { level: 'attention', reasons: attention };
  return { level: 'good', reasons: [{ key: 'health.good.sentence' }] };
}

/**
 * ADVICE gives the "What to do" text of a health reason (usability test
 * u18, K5: overload and over temperature told no action).
 */
const ADVICE: Record<string, string> = {
  'health.overload': 'health.advice.overload',
  'health.load_high': 'health.advice.load_high',
  'health.over_temp': 'health.advice.temp',
  'health.temp_high': 'health.advice.temp',
  'health.fault': 'health.advice.fault',
};

/** healthAdvice returns the i18n keys of the advice for the reasons, without repeats. */
export function healthAdvice(reasons: HealthReason[]): string[] {
  const out: string[] = [];
  for (const r of reasons) {
    const a = ADVICE[r.key];
    if (a && !out.includes(a)) out.push(a);
  }
  return out;
}

const HEALTH_ICON: Record<Health, string> = { good: '✓', attention: '⚠', problem: '⛔' };
const HEALTH_KIND: Record<Health, string> = { good: 'ok', attention: 'warn', problem: 'crit' };

/**
 * mainsBack is the end of the last power failure when it is less than
 * MAINS_BACK_MS ago: the time of the ONLINE Event and the length of the
 * failure (from the ON_BATTERY Event before it). Usability test u18, K19:
 * the card went back to "Good" without a word about the failure.
 */
export function mainsBack(events: VltEvent[], onBattery: boolean, now: number): { at: string; seconds: number } | null {
  if (onBattery) return null;
  const list = [...events].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts));
  const i = list.findIndex((e) => e.type === 'ONLINE' || e.type === 'ON_BATTERY');
  if (i < 0 || list[i].type !== 'ONLINE') return null;
  const end = Date.parse(list[i].ts);
  if (Number.isNaN(end) || now - end > MAINS_BACK_MS || now < end - 60_000) return null;
  const start = list.slice(i + 1).find((e) => e.type === 'ON_BATTERY' && e.data?.active !== false);
  if (!start) return null;
  const seconds = Math.max(0, Math.round((end - Date.parse(start.ts)) / 1000));
  return Number.isFinite(seconds) ? { at: list[i].ts, seconds } : null;
}

/** durationText is a short length: "10 s" or "3 minutes". */
export function durationText(seconds: number): string {
  return seconds < 60 ? seconds + ' ' + t('unit.s') : tn('unit.n.minutes', Math.round(seconds / 60));
}

/** plainEvent is one Event in plain language, for example "Power failure". */
export function plainEvent(e: VltEvent): string {
  const title = eventTypeText(e.type);
  return e.data?.active === false ? t('plain.ended', { title }) : title;
}

/** triggerSentence is the trigger of the automatic shutdown in one sentence. */
export function triggerSentence(p: PolicyInfo | null): string {
  const st = p?.settings;
  if (!st) return DASH;
  const action = st.action === 'hibernate' ? t('simple.action.hibernate') : t('simple.action.shutdown');
  return t('simple.trigger', {
    action,
    battery: Math.round(Number(st['trigger.on_battery_seconds'] ?? 0) / 60),
    runtime: Number(st['trigger.runtime_below_minutes'] ?? 0),
    charge: Number(st['trigger.charge_below_percent'] ?? 0),
  });
}

/**
 * ModeChoice switches between Simple and Expert. While the GUI is locked
 * (a PIN is set), the choice is disabled (usability test u13, finding 13).
 */
export function ModeChoice({ name = 'ui-mode' }: { name?: string }) {
  const m = useStore(ui).mode;
  useStore(app);
  const locked = modeLocked();
  const pick = (v: UIMode) => void setMode(v);
  return (
    <fieldset class="radio" disabled={locked}>
      <legend>{t('mode.ui.title')}</legend>
      <label class="check"><input type="radio" name={name} checked={m === 'simple'} disabled={locked} onChange={() => pick('simple')} /> {t('mode.ui.simple')}</label>
      <label class="check"><input type="radio" name={name} checked={m === 'expert'} disabled={locked} onChange={() => pick('expert')} /> {t('mode.ui.expert')}</label>
      {locked ? <p class="note">{t('locked.need')}</p> : null}
      <p class="small">{t('mode.ui.help')}</p>
    </fieldset>
  );
}

/**
 * openExpertScreen opens a screen of Expert mode, for example the Shutdown
 * Policy screen. Simple mode has no elevated settings (OD-53), so the
 * automatic shutdown and the notifications are set in Expert mode
 * (usability test u18, K4: Simple mode had no way to them). It does not
 * change a setting. While the GUI is locked, it does nothing and gives
 * false.
 */
export async function openExpertScreen(route: 'policy' | 'notifications'): Promise<boolean> {
  if (!(await setMode('expert'))) return false;
  if (typeof location !== 'undefined') location.hash = '#' + route;
  return true;
}

/** ExpertLinks are the buttons to the Expert screens of Simple mode. */
function ExpertLinks({ auto, notify }: { auto: boolean; notify?: boolean }) {
  const [locked, setLocked] = useState(false);
  const open = (r: 'policy' | 'notifications') => void openExpertScreen(r).then((ok) => setLocked(!ok));
  return (
    <>
      <div class="row">
        <button type="button" onClick={() => open('policy')}>{t(auto ? 'simple.auto.change' : 'simple.auto.setup')}</button>
        {notify ? <button type="button" onClick={() => open('notifications')}>{t('simple.notify.setup')}</button> : null}
      </div>
      {locked ? <p class="note" role="status">{t('locked.need')}</p> : null}
    </>
  );
}

function Tile({ label, text, hint }: { label: string; text: string; hint?: string }) {
  return (
    <div class="tile" title={hint}>
      <div class="tile-label">{label}</div>
      <div class="tile-value">{text}</div>
      {hint ? <div class="tile-hint small">{hint}</div> : null}
    </div>
  );
}

export function Simple() {
  const s = useStore(app);
  const [panel, setPanel] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (panel) reveal(panelRef.current);
  }, [panel]);
  const h = health(s.status, s.countdown);
  const m = liveValues(s.status);
  const charge = m['battery.charge'] ?? m['battery.charge_estimate'];
  const auto = s.status ? !!s.status.policy_active : !!s.policy?.active;
  const back = mainsBack(s.events, !!s.status?.ups?.on_battery, Date.now());
  return (
    <div class="screen simple">
      <h2 class="sr-only">{t('mode.ui.simple')}</h2>
      <section class={'card status-card status-' + HEALTH_KIND[h.level]} aria-labelledby="health-title" data-health={h.level}>
        <span class="status-icon" aria-hidden="true">{HEALTH_ICON[h.level]}</span>
        <div role="status" aria-live="polite">
          <h3 id="health-title">{t('health.' + h.level)}</h3>
          <p class="status-sentence">{t(h.reasons[0].key, h.reasons[0].vars)}</p>
          {h.reasons.length > 1 ? (
            <ul class="status-more">
              {h.reasons.slice(1).map((r) => <li>{t(r.key, r.vars)}</li>)}
            </ul>
          ) : null}
          {healthAdvice(h.reasons).map((a) => (
            <p class="status-advice"><strong>{t('health.advice.title')}</strong> {t(a)}</p>
          ))}
          {s.status && h.reasons.some((r) => r.key === 'health.comm_lost') ? <CommLostHelp s={s.status} simple /> : null}
        </div>
        {back ? <p class="status-note small">{t('health.mains_back', { time: time(back.at), duration: durationText(back.seconds) })}</p> : null}
      </section>
      <section class="tiles" aria-label={t('dash.values')}>
        <Tile label={t('dash.battery_charge')} text={value(charge, 0)} />
        <Tile label={t('dash.load')} text={value(m['load.percent'], 0)} />
        <Tile label={t('dash.runtime')} text={value(m['battery.runtime'], 0, t('unit.min'))} hint={runtimeMissing(s.status) ? t('dash.runtime.none') : undefined} />
        <Tile label={t('dash.input_voltage')} text={value(m['input.voltage'], 0)} />
        <Tile label={t('dash.output_voltage')} text={value(m['output.voltage'], 0)} />
        <Tile label={t('simple.health')} text={t('health.' + h.level)} />
      </section>
      <section class="card" aria-labelledby="auto-title">
        <h3 id="auto-title">{t('simple.auto')}</h3>
        <p>
          <strong>{auto ? t('simple.auto.on') : t('simple.auto.off')}</strong>
          {auto ? <> {triggerSentence(s.policy)}</> : null}
        </p>
        {!auto ? <ExpertLinks auto={auto} /> : null}
      </section>
      <section class="card" aria-labelledby="simple-chart-title">
        <h3 id="simple-chart-title">{t('simple.chart')}</h3>
        <History simple />
      </section>
      <section class="card" aria-labelledby="simple-events-title">
        <h3 id="simple-events-title">{t('simple.events')}</h3>
        {s.events.length === 0 ? <p>{t('event.none')}</p> : (
          <ul class="simple-events">
            {s.events.slice(0, 3).map((e) => <li><span class="small">{time(e.ts)}</span> {plainEvent(e)}</li>)}
          </ul>
        )}
      </section>
      <div class="row">
        <button type="button" aria-expanded={panel} onClick={() => setPanel(!panel)}>{t('simple.settings')}</button>
      </div>
      {panel ? (
        <section class="card simple-settings" aria-labelledby="simple-settings-title" ref={panelRef}>
          <h3 id="simple-settings-title">{t('simple.settings')}</h3>
          <LanguageSettings />
          <ScaleChoice id="ui-scale-simple" />
          <ModeChoice name="ui-mode-simple" />
          <p class="small">{t('simple.expert.note')}</p>
          <ExpertLinks auto={auto} notify />
          <button type="button" onClick={() => startWizard()}>{t('wizard.general.start')}</button>
        </section>
      ) : null}
    </div>
  );
}
