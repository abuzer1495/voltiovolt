// SPDX-License-Identifier: AGPL-3.0-or-later
// UPS Control screen (VLT-IS-006 TASK 03-00-00-008 step 1): battery test,
// cancel test, beeper. Each button needs the elevated state and the
// function in ups.control.capabilities. There is no button for the
// shutdown commands (SEC-098).
import { useEffect, useState } from 'preact/hooks';
import { api, errorCode, type UPSCaps, type UPSControlResult } from '../api';
import { Badge, Confirm, errText } from '../components';
import { DASH, time } from '../format';
import { t } from '../i18n';
import { app } from '../state';
import { useStore } from '../store';

export const START_TEXT = 'START TEST';
export const UNTIL_LOW_TEXT = 'TEST UNTIL LOW';

type Msg = { kind: 'ok' | 'error'; text: string } | null;

/** TEST_POLL_MS is the read interval of the capabilities while a test runs. */
export const TEST_POLL_MS = 2000;

/**
 * testWatchMs is how long the screen reads the last test result after a
 * test request: the test time and one minute more. vltd finds the end of
 * a test at the next fast poll, so the result is there a few seconds
 * after the test.
 */
export function testWatchMs(fn: string, minutes: number): number {
  switch (fn) {
    case 'test.10s':
    case 'test.cancel':
      return 90_000;
    case 'test.minutes':
      return (minutes * 60 + 90) * 1000;
    case 'test.until_low':
      return 4 * 3600 * 1000;
    default:
      return 0;
  }
}


/**
 * resultText is the result of one UPS Control request. It names the
 * action in the current language (the label of the button), not the
 * protocol command (for example "Q" for the beeper).
 */
export function resultText(r: UPSControlResult, action: string): string {
  if (r.no_send) return t('ups.r.nosend');
  return t(r.verified ? 'ups.r.verified' : 'ups.r.notverified', { action, sends: r.sends });
}

/**
 * BusyNote tells which command runs, with the seconds since the click
 * (usability test u13, finding 21: the buttons were disabled for some
 * seconds with only a general text at the end of the screen, and a
 * second click was ignored without a message). It is shown in the card
 * of the pressed button.
 */
export function BusyNote({ action, since }: { action: string; since: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.floor((now - since) / 1000));
  return (
    <p class="msg msg-info busy" role="status" aria-live="polite">
      <span aria-hidden="true">⏳</span> {t('ups.busy.action', { action, s })}
    </p>
  );
}

export function UPSControl() {
  const s = useStore(app);
  const elevated = !!s.auth?.elevated;
  const [caps, setCaps] = useState<UPSCaps | null>(null);
  const [minutes, setMinutes] = useState('1');
  const [ask, setAsk] = useState<null | '10s' | 'minutes'>(null);
  const [low, setLow] = useState(false);
  const [lowText, setLowText] = useState('');
  const [busy, setBusy] = useState(false);
  // The command that runs: its name and its card, for BusyNote.
  const [running, setRunning] = useState<{ action: string; card: 'test' | 'beeper'; since: number } | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  // After a test request: read the capabilities until the last test
  // result changes, so the result shows a few seconds after the end of
  // the test (not only at the next visit of the screen).
  const [watch, setWatch] = useState<{ before: string; until: number } | null>(null);
  const load = () => api.upsCaps().then(setCaps, (e) => setMsg({ kind: 'error', text: errText(errorCode(e)) }));
  useEffect(() => {
    void load();
  }, []);
  useEffect(() => {
    if (!watch) return undefined;
    const id = setInterval(() => {
      if (Date.now() > watch.until) {
        setWatch(null);
        return;
      }
      api.upsCaps().then((c) => {
        setCaps(c);
        if ((c.last_test?.end ?? '') !== watch.before) setWatch(null);
      }, () => undefined);
    }, TEST_POLL_MS);
    return () => clearInterval(id);
  }, [watch]);
  const has = (f: string) => !!caps?.functions?.includes(f);
  const off = (f: string) => !elevated || !has(f) || busy;
  async function run(p: () => Promise<UPSControlResult>, action: string, card: 'test' | 'beeper' = 'test') {
    setBusy(true);
    setRunning({ action, card, since: Date.now() });
    setMsg(null);
    try {
      const before = caps?.last_test?.end ?? '';
      const r = await p();
      setMsg({ kind: r.verified ? 'ok' : 'error', text: resultText(r, action) });
      const ms = r.verified ? testWatchMs(r.function, n) : 0;
      if (ms > 0) setWatch({ before, until: Date.now() + ms });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    } finally {
      setBusy(false);
      setRunning(null);
      void load();
    }
  }
  const n = Number(minutes.trim());
  const minutesOK = /^\d+$/.test(minutes.trim()) && n >= 1 && n <= 99;
  const lt = caps?.last_test;
  return (
    <div class="screen">
      <h2>{t('nav.ups')}</h2>
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      {caps && !caps.connected ? <p class="note">{t('ups.noups')}</p> : null}
      <section class="card" aria-labelledby="ups-test-title">
        <h3 id="ups-test-title">{t('ups.test')}</h3>
        <div class="buttons">
          <button type="button" disabled={off('test.10s')} onClick={() => setAsk('10s')}>{t('ups.test.10s')}</button>
        </div>
        <div class="form">
          <label for="ups-minutes">{t('ups.test.minutes.label')}</label>
          <input id="ups-minutes" inputMode="numeric" value={minutes} disabled={off('test.minutes')} aria-invalid={minutesOK ? undefined : true}
            aria-describedby="ups-minutes-hint" onInput={(e) => setMinutes((e.target as HTMLInputElement).value)} />
          <span id="ups-minutes-hint" class="hint">{t('policy.range', { min: 1, max: 99, unit: t('unit.min') })}</span>
          <button type="button" disabled={off('test.minutes') || !minutesOK} onClick={() => setAsk('minutes')}>{t('ups.test.minutes')}</button>
        </div>
        <div class="buttons">
          <button type="button" class="danger" disabled={off('test.until_low')} onClick={() => { setLow(true); setLowText(''); }}>{t('ups.test.low')}</button>
          <button type="button" disabled={off('test.cancel')} onClick={() => void run(() => api.upsTestCancel(), t('ups.test.cancel'))}>{t('ups.test.cancel')}</button>
        </div>
        {low ? (
          <form class="form" onSubmit={(e) => { e.preventDefault(); if (lowText !== UNTIL_LOW_TEXT) return; setLow(false); void run(() => api.upsTestStart('until_low', 0, UNTIL_LOW_TEXT), t('ups.test.low')); }}>
            <div class="banner banner-warn" role="note">
              <span aria-hidden="true" class="banner-icon">⚠</span>
              <span>{t('ups.test.low.warning')}</span>
            </div>
            <label for="ups-low-text">{t('ups.test.low.label', { text: UNTIL_LOW_TEXT })}</label>
            <input id="ups-low-text" autoComplete="off" value={lowText} onInput={(e) => setLowText((e.target as HTMLInputElement).value)} />
            <button type="submit" class="danger" disabled={lowText !== UNTIL_LOW_TEXT || off('test.until_low')}>{t('ups.test.low.start')}</button>
            <button type="button" onClick={() => setLow(false)}>{t('common.cancel')}</button>
          </form>
        ) : null}
        {ask ? (
          <Confirm text={t('ups.test.confirm')} confirmLabel={t('ups.test.start')}
            onConfirm={() => { const k = ask; setAsk(null); void run(() => api.upsTestStart(k, k === 'minutes' ? n : 0, START_TEXT), k === 'minutes' ? t('ups.act.minutes', { n }) : t('ups.test.10s')); }}
            onCancel={() => setAsk(null)} />
        ) : null}
        {running?.card === 'test' ? <BusyNote action={running.action} since={running.since} /> : null}
        <h4>{t('ups.last')}</h4>
        {lt ? (
          <p>
            {lt.result === 'TEST_PASSED' ? <Badge kind="ok" icon="✓" text={t('ups.passed')} /> : <Badge kind="crit" icon="✕" text={t('ups.failed')} />}{' '}
            {time(lt.end)}
            {lt.cancelled ? ' · ' + t('ups.cancelled') : ''}
            {lt.battery_low ? ' · ' + t('ups.battery_low') : ''}
            {lt.ups_failed ? ' · ' + t('ups.ups_failed') : ''}
          </p>
        ) : <p>{DASH}</p>}
      </section>
      <section class="card" aria-labelledby="ups-beeper-title">
        <h3 id="ups-beeper-title">{t('ups.beeper')}</h3>
        <div class="buttons">
          <button type="button" disabled={off('beeper')} aria-busy={running?.action === t('ups.beeper.on') || undefined}
            onClick={() => void run(() => api.upsBeeperSet(true), t('ups.beeper.on'), 'beeper')}>{t('ups.beeper.on')}</button>
          <button type="button" disabled={off('beeper')} aria-busy={running?.action === t('ups.beeper.off') || undefined}
            onClick={() => void run(() => api.upsBeeperSet(false), t('ups.beeper.off'), 'beeper')}>{t('ups.beeper.off')}</button>
        </div>
        {running?.card === 'beeper' ? <BusyNote action={running.action} since={running.since} /> : null}
      </section>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </div>
  );
}
