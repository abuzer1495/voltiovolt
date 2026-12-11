// SPDX-License-Identifier: AGPL-3.0-or-later
// PIN screens: first start "Set PIN", login (unlock) and PIN change
// (TASK 03-00-00-003).
import { useEffect, useState } from 'preact/hooks';
import { api, errorCode } from '../api';
import { HelpLine } from '../help';
import { t } from '../i18n';

export const PIN_MIN = 6;
export const PIN_MAX = 64;

/**
 * pinProblem checks the length, the characters and the simple rules of a
 * PIN. The rules are the same as ValidatePIN in internal/auth/pin.go. vltd
 * also checks the list of common PINs; the GUI shows pin.err.weak.common
 * when vltd refuses a PIN that passed these checks.
 */
export function pinProblem(pin: string): string | null {
  if (pin.length < PIN_MIN || pin.length > PIN_MAX) return 'pin.err.length';
  if (!/^[A-Za-z0-9]+$/.test(pin)) return 'pin.err.chars';
  const low = pin.toLowerCase();
  if ([...low].every((c) => c === low[0])) return 'pin.err.weak.same';
  if (isSequence(low)) return 'pin.err.weak.sequence';
  return null;
}

function isDigit(c: string): boolean {
  return c >= '0' && c <= '9';
}

/** isSequence is sequence() of internal/auth/pin.go: 1234567890, 654321, abcdef, fedcba. */
function isSequence(s: string): boolean {
  const step = (a: string, b: string): number => {
    if (isDigit(a) && isDigit(b)) {
      const d = (b.charCodeAt(0) - a.charCodeAt(0) + 10) % 10;
      return d === 1 ? 1 : d === 9 ? -1 : 0;
    }
    if (!isDigit(a) && !isDigit(b)) return b.charCodeAt(0) - a.charCodeAt(0);
    return 0;
  };
  const d = step(s[0], s[1]);
  if (d !== 1 && d !== -1) return false;
  for (let i = 2; i < s.length; i++) if (step(s[i - 1], s[i]) !== d) return false;
  return true;
}

/**
 * fieldValue reads the live DOM value of an input in the submitted form.
 * Autofill, a password manager and some IME paths write the field without
 * an "input" event, so the Preact state can be empty (VLT-IS-009 R-02,
 * web/src/screens/pin.tsx).
 */
export function fieldValue(e: Event, id: string): string {
  const form = e.currentTarget as HTMLFormElement | null;
  if (!form || typeof form.querySelector !== 'function') return '';
  const el = form.querySelector('#' + id) as HTMLInputElement | null;
  return el?.value ?? '';
}

function onPINInput(set: (v: string) => void) {
  return (e: Event) => set((e.target as HTMLInputElement).value);
}

export function PinRules() {
  return (
    <ul class="rules" aria-label={t('pin.rules.title')}>
      <li>{t('pin.rules.length', { min: PIN_MIN, max: PIN_MAX })}</li>
      <li>{t('pin.rules.chars')}</li>
      <li>{t('pin.rules.simple')}</li>
      <li>{t('pin.rules.common')}</li>
    </ul>
  );
}

function errText(code: string): string {
  const k = 'err.' + code;
  const s = t(k);
  return s === k ? t('err.ipc_error') : s;
}

/** SetPin is the only screen at first start. With change, it is the PIN change of the Security screen. */
export function SetPin({ change = false, onDone, nested = false }: { change?: boolean; onDone?: () => void; nested?: boolean }) {
  const [current, setCurrent] = useState('');
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [msg, setMsg] = useState<{ kind: 'error' | 'ok'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const id = change ? 'chg' : 'set';
  async function submit(e: Event) {
    e.preventDefault();
    // A PIN change needs the current PIN (usability test u13, finding 12).
    const currentVal = change ? fieldValue(e, id + '-current') : '';
    if (change) setCurrent(currentVal);
    const value = fieldValue(e, id + '-pin');
    const againVal = fieldValue(e, id + '-again');
    setPin(value);
    setAgain(againVal);
    if (change && !currentVal) return setMsg({ kind: 'error', text: t('pin.err.current') });
    const p = pinProblem(value);
    if (p) return setMsg({ kind: 'error', text: t(p) });
    if (value !== againVal) return setMsg({ kind: 'error', text: t('pin.err.mismatch') });
    setBusy(true);
    try {
      if (change) await api.changePIN(currentVal, value);
      else await api.setPIN(value);
      setCurrent('');
      setPin('');
      setAgain('');
      setMsg({ kind: 'ok', text: t(change ? 'pin.changed' : 'pin.set.done') });
      onDone?.();
    } catch (err) {
      // The GUI checks the length, the characters and the simple rules
      // before the call. Thus "invalid" from vltd here is the common PIN
      // rule (ErrPINWeak); show that reason, not the general text.
      const code = errorCode(err);
      let text = errText(code);
      if (change && code === 'pin_incorrect') text = t('pin.err.current.incorrect');
      else if (code === 'invalid') text = t('pin.err.weak.common');
      setMsg({ kind: 'error', text });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section class="card pin" aria-labelledby={id + '-title'}>
      {change || nested ? (
        <h3 id={id + '-title'}>{t(change ? 'pin.change.title' : 'pin.set.title')}</h3>
      ) : (
        <h2 id={id + '-title'}>{t('pin.set.title')}</h2>
      )}
      {change ? null : <p>{t('pin.set.intro')}</p>}
      {change ? null : <HelpLine text={t('help.pin')} />}
      <PinRules />
      <form onSubmit={submit}>
        {change ? (
          <>
            <label for={id + '-current'}>{t('pin.current')}</label>
            <input id={id + '-current'} name="pin-current" type="password" autoComplete="current-password" value={current} maxLength={PIN_MAX}
              onInput={onPINInput(setCurrent)} onChange={onPINInput(setCurrent)} />
          </>
        ) : null}
        <label for={id + '-pin'}>{t(change ? 'pin.new' : 'pin.label')}</label>
        <input id={id + '-pin'} name="pin" type="password" autoComplete="new-password" value={pin} maxLength={PIN_MAX}
          onInput={onPINInput(setPin)} onChange={onPINInput(setPin)} />
        <label for={id + '-again'}>{t('pin.again')}</label>
        <input id={id + '-again'} name="pin-again" type="password" autoComplete="new-password" value={again} maxLength={PIN_MAX}
          onInput={onPINInput(setAgain)} onChange={onPINInput(setAgain)} />
        <button type="submit" disabled={busy}>{t(change ? 'pin.change.button' : 'pin.set.button')}</button>
      </form>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

/** remaining returns the seconds until an RFC 3339 time (0 if past or empty). */
export function remaining(until: string | undefined, now: number = Date.now()): number {
  if (!until) return 0;
  const t0 = Date.parse(until);
  if (Number.isNaN(t0)) return 0;
  return Math.max(0, Math.ceil((t0 - now) / 1000));
}

/** Login is the PIN entry to unlock (auth.login). It shows the block time. */
export function Login({ blockUntil, portable = false, onDone, onForgot }: {
  blockUntil?: string;
  portable?: boolean;
  onDone?: () => void;
  onForgot?: () => void;
}) {
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [until, setUntil] = useState(blockUntil);
  const [left0, setAttempts] = useState(0);
  const [, tick] = useState(0);
  const [forgot, setForgot] = useState(false);
  useEffect(() => setUntil(blockUntil), [blockUntil]);
  const left = remaining(until);
  useEffect(() => {
    if (left <= 0) return;
    const h = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(h);
  }, [left > 0]);
  async function submit(e: Event) {
    e.preventDefault();
    const value = fieldValue(e, 'login-pin');
    setPin(value);
    setMsg(null);
    if (value === '') {
      setMsg(t('pin.err.length'));
      return;
    }
    try {
      await api.login(value);
      setPin('');
      setAttempts(0);
      onDone?.();
    } catch (err) {
      setPin('');
      const code = errorCode(err);
      setMsg(errText(code));
      try {
        const a = await api.authStatus();
        setUntil(a.block_until);
        setAttempts(a.block_until ? 0 : a.attempts_left ?? 0);
      } catch {
        /* the connection state shows the problem */
      }
    }
  }
  async function forgotSubmit(e: Event) {
    e.preventDefault();
    const value = fieldValue(e, 'forgot-reset');
    setMsg(null);
    if (value !== 'RESET') {
      setMsg(t('err.invalid'));
      return;
    }
    try {
      await api.forgotPIN(value);
      onForgot?.();
      onDone?.();
    } catch (err) {
      setMsg(errText(errorCode(err)));
    }
  }
  return (
    <section class="card pin" aria-labelledby="login-title">
      <h2 id="login-title">{t('login.title')}</h2>
      <form onSubmit={submit}>
        <label for="login-pin">{t('pin.label')}</label>
        <input id="login-pin" name="pin" type="password" autoComplete="current-password" value={pin} maxLength={PIN_MAX}
          disabled={left > 0} onInput={onPINInput(setPin)} onChange={onPINInput(setPin)} />
        {/* Do not disable on an empty Preact state: autofill can fill the
            field without an input event (VLT-IS-009 R-02). */}
        <button type="submit" disabled={left > 0}>{t('login.button')}</button>
      </form>
      {left > 0 ? <p role="status" class="msg msg-error">{t('login.blocked', { seconds: left })}</p> : null}
      {left <= 0 && left0 > 0 ? (
        <p role="status" class="msg msg-error" id="login-attempts">
          {t(left0 === 1 ? 'login.attempts.one' : 'login.attempts', { n: left0 })}
        </p>
      ) : null}
      {portable ? (
        forgot ? (
          <form id="forgot-form" onSubmit={forgotSubmit}>
            <p>{t('login.forgot.text')}</p>
            <label for="forgot-reset">{t('login.forgot.confirm')}</label>
            <input id="forgot-reset" name="reset" type="text" autoComplete="off" />
            <button type="submit">{t('login.forgot.button')}</button>
            <button type="button" onClick={() => setForgot(false)}>{t('common.cancel')}</button>
          </form>
        ) : (
          <p><button type="button" class="link" onClick={() => { setForgot(true); setMsg(null); }}>{t('login.forgot')}</button></p>
        )
      ) : null}
      {msg ? <p role="alert" class="msg msg-error">{msg}</p> : null}
    </section>
  );
}
