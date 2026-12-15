// SPDX-License-Identifier: AGPL-3.0-or-later
// Shutdown Policy screen (TASK 03-00-00-006).
// WARNING: This screen controls the automatic shutdown of the computer.
import { useEffect, useRef, useState } from 'preact/hooks';
import { eventTypeText } from './dashboard';
import { api, errorCode, type Countdown, type PolicyInfo, type SimResult } from '../api';
import { Badge, Confirm, errText } from '../components';
import { HelpLine } from '../help';
import { DASH, time } from '../format';
import { t, tn } from '../i18n';
import { canActivate, FIELDS, toValues, type Field } from '../policyform';
import { reveal } from '../reveal';
import { app, refreshPolicy } from '../state';
import { useStore } from '../store';

function show(f: Field, v: unknown): string {
  if (f.kind === 'bool') return t(v ? 'common.on' : 'common.off');
  if (f.kind === 'action') return t('policy.action.' + String(v));
  return `${v} ${f.unit ? t('unit.' + f.unit) : ''}`.trim();
}

/**
 * policyValueText is a policy value as the user reads it: the unit of a
 * number, the word of an action or a switch, and "Off" for a trigger with
 * the value 0 (usability test u18, K1: the wizard showed raw values such
 * as "300" and "on").
 */
export function policyValueText(f: Field, v: unknown): string {
  if (v === undefined || v === null) return DASH;
  if (f.key.startsWith('trigger.') && (v === 0 || v === false)) return t('common.off');
  return show(f, v);
}

function formOf(p: PolicyInfo): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const f of FIELDS) {
    const v = p.settings[f.key];
    out[f.key] = f.kind === 'int' ? String(v) : (v as string | boolean);
  }
  return out;
}

/**
 * UPSOffNote is the WARNING and the explanation of the UPS output off step
 * (VLT-IS-006 TASK 03-00-00-008 step 2).
 */
export function UPSOffNote({ form }: { form: Record<string, string | boolean> }) {
  return (
    <div class="upsoff">
      <h4>{t('policy.upsoff.title')}</h4>
      <div class="banner banner-warn" role="note">
        <span aria-hidden="true" class="banner-icon">⚠</span>
        <span>{t('policy.upsoff.warning')}</span>
      </div>
      <p class="note">
        {t('policy.upsoff.text', { delay: tn('unit.n.minutes', String(form['ups_off.delay_minutes'])), restore: tn('unit.n.minutes', String(form['ups_off.restore_minutes'])) })}
      </p>
      <HelpLine text={t('help.policy.ups_off.example')} />
    </div>
  );
}

export function PolicyForm({ p, onSaved, onChange, onCancel }: { p: PolicyInfo; onSaved: (p: PolicyInfo) => void; onChange?: () => void; onCancel?: () => void }) {
  const [form, setFormState] = useState(formOf(p));
  // Each edit tells the parent: a Simulation result is for the saved
  // values, not for the changed form.
  const setForm = (f: typeof form) => {
    setFormState(f);
    onChange?.();
  };
  const [problems, setProblems] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: Event) {
    e.preventDefault();
    setErr(null);
    const r = toValues(form);
    setProblems(r.problems);
    if (!r.values) return; // out of range: no policy.set
    try {
      onSaved(await api.setPolicy(r.values));
    } catch (x) {
      setErr(errText(errorCode(x)));
    }
  }
  return (
    <form class="policy-form" onSubmit={submit} noValidate>
      {FIELDS.map((f) => {
        const id = 'pf-' + f.key.replace(/\./g, '-');
        const hint = id + '-hint';
        const prob = problems[f.key];
        return (
          <>
          {f.key === 'ups_off.enabled' ? <UPSOffNote form={form} /> : null}
          <div class="field">
            {f.kind === 'bool' ? (
              <label class="check" for={id}>
                <input id={id} type="checkbox" checked={!!form[f.key]} aria-describedby={hint}
                  onChange={(e) => setForm({ ...form, [f.key]: (e.target as HTMLInputElement).checked })} />
                {t('policy.f.' + f.key)}
              </label>
            ) : (
              <>
                <label for={id}>{t('policy.f.' + f.key)}</label>
                {f.kind === 'action' ? (
                  <select id={id} value={String(form[f.key])} aria-describedby={hint}
                    onChange={(e) => setForm({ ...form, [f.key]: (e.target as HTMLSelectElement).value })}>
                    <option value="shutdown">{t('policy.action.shutdown')}</option>
                    <option value="hibernate">{t('policy.action.hibernate')}</option>
                  </select>
                ) : (
                  <input id={id} inputMode="numeric" value={String(form[f.key])} aria-invalid={prob ? true : undefined} aria-describedby={hint}
                    onInput={(e) => setForm({ ...form, [f.key]: (e.target as HTMLInputElement).value })} />
                )}
              </>
            )}
            <span id={hint} class="hint">
              {t('policy.default', { value: show(f, f.def) })}
              {f.kind === 'int' ? ' · ' + t('policy.range', { min: f.min ?? 0, max: f.max ?? 0, unit: f.unit ? t('unit.' + f.unit) : '' }) : ''}
              {f.kind === 'int' && f.key.startsWith('trigger.') ? ' · ' + t('policy.zero_off') : ''}
            </span>
            {t('help.policy.' + f.key) !== 'help.policy.' + f.key ? (
              <HelpLine
                text={t('help.policy.' + f.key)}
                more={t('help.policy.' + f.key + '.more') !== 'help.policy.' + f.key + '.more' ? t('help.policy.' + f.key + '.more') : undefined}
              />
            ) : null}
            {prob ? <span class="msg msg-error" role="alert">{t(prob, { min: f.min ?? 0, max: f.max ?? 0 })}</span> : null}
          </div>
          </>
        );
      })}
      <div class="row">
        <button type="submit" class="primary">{t('common.save')}</button>
        {onCancel ? <button type="button" onClick={onCancel}>{t('common.cancel')}</button> : null}
      </div>
      {err ? <p role="alert" class="msg msg-error">{err}</p> : null}
    </form>
  );
}

/** known gives the text of an i18n key, or null when the key is not known. */
function known(key: string): string | null {
  const s = t(key);
  return s === key ? null : s;
}

/**
 * stepDetail is the text of a Simulation step detail. vltd gives codes
 * (Event types, trigger names, the action); the GUI shows the plain
 * names (usability test u13, finding 5). Other details, for example an
 * error text, stay as they are.
 */
export function stepDetail(kind: string, detail: string): string {
  switch (kind) {
    case 'event':
      return eventTypeText(detail);
    case 'trigger':
    case 'countdown_start':
      return known('trigger.' + detail) ?? detail;
    case 'shutdown_request':
      return known('sim.action.' + detail) ?? detail;
    case 'cancel':
      return known('sim.cancel.' + detail) ?? detail;
    case 'cancel_refused':
      return detail === 'LOW_BATTERY active' ? t('sim.cancel_refused.low_battery') : detail;
    case 'ups_off':
      return detail === 'started' ? t('sim.ups_off.started') : detail;
  }
  return detail;
}

export function SimView({ r }: { r: SimResult }) {
  const passed = r.scenarios.filter((s) => s.pass).length;
  return (
    <div class="sim">
      <p role="status">
        {r.passed ? <Badge kind="ok" icon="✓" text={t('sim.passed')} /> : <Badge kind="crit" icon="✕" text={t('sim.failed')} />}{' '}
        {t('sim.version', { version: r.version.slice(0, 12) })} · {time(r.time)}
      </p>
      {r.os_shutdown ? (
        <section class="scenario" aria-labelledby="sc-os-shutdown">
          <h4 id="sc-os-shutdown">
            {t('sim.check')}: {t('sim.os_shutdown')}{' '}
            {r.os_shutdown.pass ? <Badge kind="ok" icon="✓" text={t('sim.passed')} /> : <Badge kind="crit" icon="✕" text={t('sim.failed')} />}
          </h4>
          {!r.os_shutdown.pass ? <p role="alert" class="msg msg-error">{t('sim.os_shutdown.error')}</p> : null}
        </section>
      ) : null}
      <p class="small" id="sim-count">{t('sim.count', { passed, n: r.scenarios.length })}</p>
      {r.scenarios.map((s) => (
        <section class="scenario" aria-labelledby={'sc-' + s.name}>
          <h4 id={'sc-' + s.name}>
            {t('sim.s.' + s.name)}{' '}
            {s.pass ? <Badge kind="ok" icon="✓" text={t('sim.passed')} /> : <Badge kind="crit" icon="✕" text={t('sim.failed')} />}
          </h4>
          <p class="small">
            {t('sim.outcome', { outcome: t('sim.o.' + s.outcome) })}
            {s.expected ? ' · ' + t('sim.expected', { outcome: t('sim.o.' + s.expected) }) : ' · ' + t('sim.norule')}
            {s.deadline ? ' · ' + t('sim.deadline', { s: s.deadline }) : ''}
          </p>
          <ol class="steps">
            {s.steps.map((st) => (
              <li>
                <span class="vt">{t('sim.at', { s: st.t })}</span> {t('sim.k.' + st.kind)}
                {st.detail ? ': ' + stepDetail(st.kind, st.detail) : ''}
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

/**
 * currentSim is the Simulation result to show: the result of this visit
 * or the stored last result, only when it is for the current policy
 * version and the edit form has no unsaved change. An old result after
 * a change of the values is not shown.
 */
export function currentSim(sim: SimResult | null, p: PolicyInfo | null, dirty: boolean): SimResult | null {
  if (!p || dirty) return null;
  const r = sim ?? p.last_simulation?.result ?? null;
  return r && r.version === p.version ? r : null;
}

/**
 * simStale is true when the stored last Simulation is not for the values
 * on the screen: it is for an older policy version, or the edit form has
 * an unsaved change (usability test u13, finding 4: the line "Last
 * Simulation: passed" stayed after a change and looked valid).
 */
export function simStale(p: PolicyInfo | null, dirty: boolean): boolean {
  const ls = p?.last_simulation;
  return !!ls && (dirty || ls.version !== p!.version);
}

/**
 * activateText is the text of the Activate confirmation: what happens and
 * the values of the saved policy (usability test u13, finding 9: the
 * confirmation did not tell the delays). One line for each value.
 */
export function activateText(p: PolicyInfo): string {
  const lines = [t('policy.activate.confirm'), t('policy.activate.values')];
  for (const f of FIELDS) {
    if (!f.key.startsWith('trigger.') && f.key !== 'countdown_seconds' && f.key !== 'action') continue;
    const v = p.settings[f.key];
    const off = f.key.startsWith('trigger.') && (v === 0 || v === false);
    lines.push('• ' + t('policy.f.' + f.key) + ': ' + (off ? t('common.off') : show(f, v)));
  }
  return lines.join('\n');
}

export function ShutdownStatus({ cd }: { cd: Countdown | null }) {
  return (
    <section class="card" aria-labelledby="sd-title">
      <h3 id="sd-title">{t('sd.title')}</h3>
      <p role="status" aria-live="polite">
        {!cd ? DASH : cd.active ? (
          <Badge kind="crit" icon="⏻" text={t('sd.running', { seconds: cd.remaining_seconds, trigger: t('trigger.' + (cd.trigger ?? 'unknown')) })} />
        ) : cd.requested ? (
          <Badge kind="crit" icon="⏻" text={t('sd.requested')} />
        ) : (
          <Badge kind="ok" icon="○" text={t('sd.none')} />
        )}
      </p>
    </section>
  );
}

export function Policy() {
  const s = useStore(app);
  const elevated = !!s.auth?.elevated;
  const p = s.policy;
  const [edit, setEdit] = useState(false);
  const editRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (edit) reveal(editRef.current);
  }, [edit]);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error' | 'warn'; text: string } | null>(null);
  const [sim, setSim] = useState<SimResult | null>(null);
  const [ask, setAsk] = useState<'activate' | 'deactivate' | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    refreshPolicy();
    void api.shutdownStatus().then((cd) => app.set({ countdown: cd }), () => undefined);
  }, []);
  const [dirty, setDirty] = useState(false);
  const lastSim = currentSim(sim, p, dirty);
  async function run(f: () => Promise<unknown>, ok?: string) {
    setBusy(true);
    setMsg(null);
    try {
      await f();
      if (ok) setMsg({ kind: 'ok', text: t(ok) });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    } finally {
      setBusy(false);
      refreshPolicy();
    }
  }
  return (
    <div class="screen">
      <h2>{t('nav.policy')}</h2>
      <div class="banner banner-warn" role="note">
        <span aria-hidden="true" class="banner-icon">⚠</span>
        <span>{t('policy.warning')}</span>
      </div>
      <ShutdownStatus cd={s.countdown} />
      {!p ? (
        <p role="status">{t('common.loading')}</p>
      ) : (
        <>
          <section class="card" aria-labelledby="pol-title">
            <h3 id="pol-title">{t('policy.current')}</h3>
            <p>
              {p.active ? <Badge kind="ok" icon="✓" text={t('policy.active')} /> : <Badge kind="warn" icon="○" text={t('policy.inactive')} />}{' '}
              {p.fallback ? <Badge kind="warn" icon="⚠" text={t('policy.fallback')} /> : null} {t('sim.version', { version: p.version.slice(0, 12) })}
            </p>
            {p.fallback ? <p class="note">{t('fallback.banner')}</p> : null}
            <dl class="kv">
              {FIELDS.map((f) => (
                <div>
                  <dt>{t('policy.f.' + f.key)}</dt>
                  <dd>{show(f, p.settings[f.key])}</dd>
                </div>
              ))}
            </dl>
            <p class="small" data-stale={simStale(p, dirty) ? 'true' : undefined}>
              {t('policy.lastsim')}{' '}
              {p.last_simulation
                ? `${t(p.last_simulation.passed ? 'sim.passed' : 'sim.failed')} · ${t('sim.version', { version: p.last_simulation.version.slice(0, 12) })} · ${time(p.last_simulation.time)}`
                : DASH}
              {simStale(p, dirty) ? <> · <Badge kind="warn" icon="⚠" text={t('policy.lastsim.stale')} /></> : null}
            </p>
            {!elevated ? <p class="note">{t('locked.need')}</p> : null}
            <div class="row">
              <button type="button" disabled={!elevated || p.fallback || busy} onClick={() => { setEdit(!edit); setDirty(false); }} aria-expanded={edit}>{t('policy.edit')}</button>
              <button type="button" disabled={!elevated || busy} onClick={() => void run(async () => setSim(await api.simulate()))}>{t('policy.simulate')}</button>
              <button type="button" class="primary" disabled={!canActivate(p, elevated) || dirty || busy} onClick={() => setAsk('activate')}>{t('policy.activate')}</button>
              <button type="button" disabled={!elevated || p.fallback || !p.active || busy} onClick={() => setAsk('deactivate')}>{t('policy.deactivate')}</button>
            </div>
            {(!canActivate(p, elevated) || dirty) && elevated && !p.active && !p.fallback ? <p class="small">{t('policy.activate.rule')}</p> : null}
            {p.os_shutdown && !p.os_shutdown.pass ? <p role="alert" class="msg msg-error">{t('sim.os_shutdown.error')}</p> : null}
            {ask === 'activate' ? (
              <Confirm text={activateText(p)} confirmLabel={t('policy.activate')}
                onConfirm={() => { setAsk(null); void run(api.activatePolicy, 'policy.activated'); }} onCancel={() => setAsk(null)} />
            ) : null}
            {ask === 'deactivate' ? (
              <Confirm text={t('policy.deactivate.confirm')} confirmLabel={t('policy.deactivate')}
                onConfirm={() => { setAsk(null); void run(api.deactivatePolicy, 'policy.deactivated'); }} onCancel={() => setAsk(null)} />
            ) : null}
            {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
          </section>
          {edit && elevated && !p.fallback ? (
            <section class="card" aria-labelledby="edit-title" ref={editRef}>
              <h3 id="edit-title">{t('policy.edit')}</h3>
              <PolicyForm p={p} onChange={() => setDirty(true)} onCancel={() => { setEdit(false); setDirty(false); }}
                onSaved={(np) => { app.set({ policy: np }); setEdit(false); setDirty(false); setSim(null); setMsg({ kind: 'warn', text: t('policy.saved') }); refreshPolicy(); }} />
            </section>
          ) : null}
          {lastSim ? (
            <section class="card" aria-labelledby="sim-title">
              <h3 id="sim-title">{t('sim.title')}</h3>
              <SimView r={lastSim} />
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
