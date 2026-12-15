// SPDX-License-Identifier: AGPL-3.0-or-later
// Security screen (TASK 03-00-00-003 step 5, TASK 03-00-00-007 step 1).
import { useEffect, useState } from 'preact/hooks';
import { api, errorCode, type AboutInfo, type AuditRow, type SystemStatus } from '../api';
import { Badge, errText } from '../components';
import { DASH, time } from '../format';
import { has, t } from '../i18n';
import { app, lock } from '../state';
import { useStore } from '../store';
import { vaultReasonSlug } from '../vaultreason';
import { RemovePin } from './general';
import { SetPin } from './pin';

export const RESET_TEXT = 'RESET VAULT';
const AUDIT_PAGE = 50;

const VAULT_KIND: Record<string, 'ok' | 'warn' | 'crit' | 'info'> = {
  available: 'ok',
  'reduced protection': 'warn',
  locked: 'crit',
  'not configured': 'warn',
};

/** vaultReason returns the Vault reason in the current language. */
export function vaultReason(reason: string | undefined): string {
  if (!reason) return DASH;
  const slug = vaultReasonSlug(reason);
  return slug ? t('vault.reasonText.' + slug) : reason;
}

/**
 * keyModeText is the translated name of a Vault key mode (host, tpm2,
 * host+tpm2, dpapi, secret-service, file, unknown). An unknown value
 * stays as it is.
 */
export function keyModeText(mode: string): string {
  const k = 'vault.keymode.' + mode.replace(/[^A-Za-z0-9]+/g, '_');
  return has(k) ? t(k) : mode;
}

/** VaultTech is the reason and the key mode of the Vault. */
function VaultTech({ v }: { v: NonNullable<SystemStatus['vault']> }) {
  return (
    <>
      <p>{t('vault.reason', { reason: vaultReason(v.reason) })}</p>
      {v.key_mode ? <p title={v.key_mode}>{t('vault.keymode', { mode: keyModeText(v.key_mode) })}</p> : null}
    </>
  );
}

export function VaultView({ st }: { st: SystemStatus | null }) {
  const v = st?.vault;
  return (
    <section class="card" aria-labelledby="vault-title">
      <h3 id="vault-title">{t('vault.title')}</h3>
      {!v ? (
        <p>{DASH}</p>
      ) : (
        <>
          <p>
            <Badge kind={VAULT_KIND[v.state] ?? 'info'} icon={v.state === 'available' ? '✓' : '⚠'} text={t('vault.state.' + v.state)} />
          </p>
          {v.state === 'reduced protection' ? (
            // SEC-005: the "reduced protection" notice. Usability test u18,
            // K10: first the fact in plain words and what the user can do;
            // the technical text (TPM2, key mode, SEC-005) is in the details.
            <>
              <div class="banner banner-warn" role="note">
                <span aria-hidden="true">⚠</span>
                <div>
                  <p>{t('vault.reduced.plain')}</p>
                  <p>{t('vault.reduced.todo')}</p>
                </div>
              </div>
              <details class="vault-details">
                <summary>{t('vault.reduced.details')}</summary>
                <VaultTech v={v} />
                <p>{t(vaultReasonSlug(v.reason ?? '') === 'fileNoSecretService' ? 'vault.reduced.file' : 'vault.reduced')}</p>
              </details>
            </>
          ) : <VaultTech v={v} />}
        </>
      )}
    </section>
  );
}

export function ResetVault({ elevated, onDone }: { elevated: boolean; onDone: () => void }) {
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  async function submit(e: Event) {
    e.preventDefault();
    if (text !== RESET_TEXT) return setMsg({ kind: 'error', text: t('reset.mismatch') });
    try {
      await api.resetVault(text);
      setText('');
      setMsg({ kind: 'ok', text: t('reset.done') });
      onDone();
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
    }
  }
  return (
    <section class="card" aria-labelledby="reset-title">
      <h3 id="reset-title">{t('reset.title')}</h3>
      <p>{t('reset.explain')}</p>
      <form class="form" onSubmit={submit}>
        <label for="reset-text">{t('reset.label', { text: RESET_TEXT })}</label>
        <input id="reset-text" disabled={!elevated} value={text} autoComplete="off" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
        <button type="submit" class="danger" disabled={!elevated || text !== RESET_TEXT}>{t('reset.button')}</button>
      </form>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

export function AuditLog() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [next, setNext] = useState(0);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function load(after: number, reset: boolean) {
    try {
      const r = await api.audit(after, AUDIT_PAGE);
      setRows((o) => (reset ? r.rows ?? [] : [...o, ...(r.rows ?? [])]));
      const got = r.rows ?? [];
      setNext(r.next);
      // audit.list gives next = the last seq, also on the last page (and
      // next = after for an empty page), so "!r.next" was never true after
      // the first entries: "Load more entries" stayed for ever (usability
      // test u13, finding 23). A page with fewer rows than asked is the end.
      setDone(got.length < AUDIT_PAGE || !r.next);
    } catch (e) {
      setErr(errText(errorCode(e)));
    }
  }
  useEffect(() => {
    void load(0, true);
  }, []);
  return (
    <section class="card">
      {err ? <p role="alert" class="msg msg-error">{err}</p> : null}
      <table class="table">
        <caption>{t('audit.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('audit.seq')}</th>
            <th scope="col">{t('event.time')}</th>
            <th scope="col">{t('audit.actor')}</th>
            <th scope="col">{t('audit.action')}</th>
            <th scope="col">{t('audit.target')}</th>
            <th scope="col">{t('audit.result')}</th>
          </tr>
        </thead>
        <tbody class="selectable">
          {rows.map((r) => (
            <tr>
              <td>{r.seq}</td>
              <td>{time(r.ts)}</td>
              <td>{auditText('actor', r.actor)}</td>
              <td>{auditText('action', r.action)}</td>
              <td title={r.target || undefined}>{r.target ? auditTarget(r.target) : DASH}</td>
              <td>{auditText('result', r.result)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {done ? (
        <p class="small" role="status">{t('audit.end.n', { n: rows.length })}</p>
      ) : (
        <button type="button" onClick={() => void load(next, false)}>{t('audit.more')}</button>
      )}
    </section>
  );
}

/**
 * auditTarget returns the translated name of an audit target: a part of
 * VLT (vault, pin, policy), a setting key (ui.language), a UPS function
 * (test.10s) or a channel (desktop). A policy setting uses the name of
 * the policy field. An unknown target (for example a Secret ID or a
 * Telegram chat) shows as the raw value. The table shows the raw value
 * as the tooltip.
 */
export function auditTarget(code: string): string {
  const slug = code.replace(/[^A-Za-z0-9_]+/g, '_');
  if (has('audit.t.' + slug)) return t('audit.t.' + slug);
  if (code.startsWith('policy.') && has('policy.f.' + code.slice(7))) return t('policy.f.' + code.slice(7));
  return code;
}

/**
 * auditText returns the translated text of an audit actor, action or
 * result code. An unknown code (for example from a newer vltd) shows
 * as the raw code.
 */
export function auditText(kind: 'actor' | 'action' | 'result', code: string): string {
  const slug = code.replace(/[^A-Za-z0-9_]+/g, '_');
  if (kind === 'actor') return has('audit.actor.' + slug) ? t('audit.actor.' + slug) : code;
  if (kind === 'action') return has('audit.a.' + slug) ? t('audit.a.' + slug) : code;
  return has('audit.r.' + slug) ? t('audit.r.' + slug) : code;
}

export function Security() {
  const s = useStore(app);
  const elevated = !!s.auth?.elevated;
  const [st, setSt] = useState<SystemStatus | null>(null);
  const [about, setAbout] = useState<AboutInfo | null>(null);
  // The PIN message after the session ends: 'changed' (a PIN existed) or
  // 'set' (the first PIN). Usability test u13, finding 10: a first PIN
  // said "The PIN is changed".
  const [changed, setChanged] = useState<'changed' | 'set' | null>(null);
  const pinSet = !!s.auth?.pin_set;
  const [pinRemoved, setPinRemoved] = useState(false);
  const load = () => api.systemStatus().then(setSt, () => undefined);
  // After a PIN change the session ends (Lock): the header then shows the
  // real lock state, and the user unlocks again with the new PIN.
  const onChanged = (first: boolean) => () => {
    setChanged(first ? 'set' : 'changed');
    void lock();
  };
  useEffect(() => {
    void load();
    void api.about().then(setAbout, () => undefined);
  }, []);
  return (
    <div class="screen">
      <h2>{t('nav.security')}</h2>
      <VaultView st={st} />
      {elevated ? (
        pinSet ? <SetPin change onDone={onChanged(false)} /> : <SetPin nested onDone={onChanged(true)} />
      ) : (
        <section class="card">
          <h3>{t(changed === 'set' ? 'pin.set.title' : 'pin.change.title')}</h3>
          {changed ? <p role="status" class="msg msg-ok">{t(changed === 'set' ? 'pin.set.locked' : 'pin.changed')}</p> : null}
          <p class="note">{t('locked.need')}</p>
        </section>
      )}
      {about?.mode === 'portable' && (s.auth?.pin_set || pinRemoved) ? (
        // The same Remove PIN as on the General screen (VLT-IS-008): it
        // needs the current PIN, also when the session is locked.
        <section class="card" aria-labelledby="pin-title">
          <RemovePin onDone={() => setPinRemoved(true)} />
        </section>
      ) : null}
      <ResetVault elevated={elevated} onDone={() => void load()} />
      {elevated ? <AuditLog /> : (
        <section class="card"><h3>{t('audit.title')}</h3><p class="note">{t('locked.need')}</p></section>
      )}
    </div>
  );
}
