// SPDX-License-Identifier: AGPL-3.0-or-later
// Countdown banner and Fallback banner (TASK 03-00-00-004 step 1.4, 1.5).
import { useState } from 'preact/hooks';
import { api, errorCode, type Countdown, type StatusPush } from './api';
import { num } from './format';
import { t } from './i18n';

/** CountdownBanner shows a running countdown with the Cancel button. */
export function CountdownBanner({ cd, elevated, lowBattery }: { cd: Countdown | null; elevated: boolean; lowBattery: boolean }) {
  const [err, setErr] = useState<string | null>(null);
  if (!cd || !cd.active) return null;
  const blocked = lowBattery || !cd.cancelable;
  const disabled = blocked || !elevated;
  async function cancel() {
    setErr(null);
    try {
      await api.cancelShutdown();
    } catch (e) {
      const c = errorCode(e);
      setErr(t('err.' + c) === 'err.' + c ? t('err.ipc_error') : t('err.' + c));
    }
  }
  return (
    <div class="banner banner-crit" role="alert">
      <span aria-hidden="true" class="banner-icon">⏻</span>
      <div>
        <strong>{t(cd.action === 'hibernate' ? 'cd.title.hibernate' : 'cd.title.shutdown', { seconds: cd.remaining_seconds })}</strong>
        <div>{t('cd.trigger', { trigger: t('trigger.' + (cd.trigger ?? 'unknown')) })}</div>
        {blocked ? <div class="banner-reason">{t('cd.lowbattery')}</div> : !elevated ? <div class="banner-reason">{t('cd.unlock')}</div> : null}
        {err ? <div class="banner-reason">{err}</div> : null}
      </div>
      <button type="button" class="danger" disabled={disabled} aria-disabled={disabled} onClick={() => void cancel()}>
        {t('cd.cancel')}
      </button>
    </div>
  );
}

/**
 * PowerBanner is the power failure banner on all screens, in Simple and
 * Expert mode (usability test u13, finding 26: only the Dashboard mode
 * line told "On battery"; the History screen had no banner). It tells the
 * battery charge, the runtime and what VLT does. Not shown while the UPS
 * link is lost (the values are not current).
 * With a low battery the banner is red and tells to act now (usability
 * test u18, K6: the low battery banner was the same yellow banner).
 */
export function PowerBanner({ s, countdown }: { s: StatusPush | null; countdown: boolean }) {
  const ups = s?.ups;
  if (!ups?.on_battery || ups.comm_lost) return null;
  const m = s?.measurements ?? {};
  const charge = (m['battery.charge'] ?? m['battery.charge_estimate'])?.value;
  const runtime = m['battery.runtime']?.value;
  const parts: string[] = [];
  if (charge !== undefined) parts.push(t('power.banner.charge', { n: num(charge, 0) }));
  if (runtime !== undefined) parts.push(t('power.banner.runtime', { n: num(runtime, 0) }));
  const low = !!ups.low_battery || (ups.active ?? []).includes('LOW_BATTERY');
  const what = countdown ? '' : low
    ? t(s?.policy_active ? 'power.banner.low.auto' : 'power.banner.low.manual')
    : t(s?.policy_active ? 'power.banner.auto' : 'power.banner.manual');
  return (
    <div class={'banner power-banner ' + (low ? 'banner-crit power-banner-low' : 'banner-warn')} role="alert">
      <span aria-hidden="true" class="banner-icon">{low ? '⚠' : '⚡'}</span>
      <div>
        <strong>{t(low ? 'power.banner.low.title' : 'power.banner.title')}</strong>
        {parts.length ? <div>{parts.join(' · ')}</div> : null}
        {what ? <div>{what}</div> : null}
      </div>
    </div>
  );
}

/** FallbackBanner is the WARNING banner of the Fallback Policy. */
export function FallbackBanner({ fallback }: { fallback: boolean }) {
  if (!fallback) return null;
  return (
    <div class="banner banner-warn" role="alert">
      <span aria-hidden="true" class="banner-icon">⚠</span>
      <strong>{t('fallback.banner')}</strong>
    </div>
  );
}

/** DemoBanner is the yellow DEMO banner of OD-43, on all screens. */
export function DemoBanner({ demo }: { demo: boolean }) {
  if (!demo) return null;
  return (
    <div class="banner banner-demo" role="status">
      <strong>{t('device.demo.banner')}</strong>
    </div>
  );
}

/** DemoShutdownBanner is the dry-run shutdown text at the end of a countdown. */
export function DemoShutdownBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div class="banner banner-demo" role="status">
      <strong>{t('demo.shutdown')}</strong>
    </div>
  );
}

/** TestBanner is the blue TEST CONNECTION banner, on all screens. */
export function TestBanner({ test }: { test: boolean }) {
  if (!test) return null;
  return (
    <div class="banner banner-test" role="status">
      <strong>{t('device.test.banner')}</strong>
    </div>
  );
}

/** TestShutdownBanner is the dry-run shutdown text of the test connection (OD-46). */
export function TestShutdownBanner({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div class="banner banner-test" role="status">
      <strong>{t('device.test.shutdown')}</strong>
    </div>
  );
}
