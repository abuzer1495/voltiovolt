// SPDX-License-Identifier: AGPL-3.0-or-later
// First-run wizard (VLT-IS-007 TASK 03-00-00-008). Starts when no PIN is
// set. The user can also start it from the General screen.
import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorCode, type PolicyInfo, type SimResult, type StatusPush } from '../api';
import { Confirm, errText } from '../components';
import { useModal } from '../dialog';
import { time } from '../format';
import { HELP_LINKS, HelpLine } from '../help';
import { t, useLang } from '../i18n';
import { canActivate, FIELDS } from '../policyform';
import { app, refreshAuth, refreshPolicy } from '../state';
import { createStore, useStore } from '../store';
import { ModeView, Values, liveValues, modeOf } from './dashboard';
import { BatteryDateField } from './battery';
import { Ports } from './device';
import { policyValueText } from './policy';
import { Login, SetPin } from './pin';
import { ModeChoice } from './simple';
import { LanguageChoice } from './general';
import { ScaleChoice } from './scalechoice';
import { firstStartMode, ui } from '../mode';

export const wizardWanted = createStore({ open: false, start: '' as Step | '' });

/** startWizard opens the wizard. A start step of "pin" is for Forgot PIN (OD-40). */
export function startWizard(start?: Step): void {
  wizardWanted.set({ open: true, start: start ?? '' });
}

// VLT-IS-012 TASK 03-00-00-001 step 2 (Q-2): no step scrolls. "UPS port" and
// "E-mail" are each divided into two steps.
export const STEPS = ['pin', 'port', 'scan', 'values', 'policy', 'telegram', 'email', 'email2', 'modem', 'interface', 'summary'] as const;
export type Step = (typeof STEPS)[number];

export interface WizardResult {
  pin: boolean;
  port: string;
  values: boolean;
  policy: boolean;
  telegram: boolean;
  email: boolean;
  /** emailTest is the result of the last e-mail test in the wizard. */
  emailTest?: 'sent' | 'failed' | '';
  modem: 'yes' | 'no' | 'skip' | '';
}

const EMPTY: WizardResult = { pin: false, port: '', values: false, policy: false, telegram: false, email: false, modem: '' };

function StepIndicator({ step }: { step: Step }) {
  const i = STEPS.indexOf(step);
  // VLT-IS-012 Q-2: numbered steps on one row, so the body has the space.
  // The name of each step is the tooltip and the text for a screen reader.
  return (
    <ol class="wizard-steps" aria-label={t('wizard.progress', { n: i + 1, total: STEPS.length, title: t('wizard.step.' + step) })}>
      {STEPS.map((s, n) => (
        <li aria-current={s === step ? 'step' : undefined} title={t('wizard.step.' + s)}>
          <span aria-hidden="true">{n + 1}</span>
          <span class="sr-only">{t('wizard.step.' + s)}</span>
        </li>
      ))}
    </ol>
  );
}

function Nav({
  step,
  first,
  pinOptional,
  pinSet,
  modemReady,
  onBack,
  onSkip,
  onNext,
}: {
  step: Step;
  first: boolean;
  pinOptional: boolean;
  pinSet: boolean;
  modemReady: boolean;
  onBack: () => void;
  onSkip: () => void;
  onNext: () => void;
}) {
  const isFirst = step === 'pin' && first;
  const isLast = step === 'summary';
  const canSkip = (!isFirst && !isLast) || (step === 'pin' && pinOptional);
  const nextDisabled = (step === 'modem' && !modemReady) || (step === 'pin' && !pinOptional && !pinSet);
  return (
    <div class="wizard-footer">
      <button type="button" onClick={onBack} disabled={isFirst}>{t('wizard.back')}</button>
      <button type="button" onClick={onSkip} disabled={!canSkip}>{t('wizard.skip')}</button>
      <button type="button" class="primary" onClick={onNext} disabled={nextDisabled}>
        {isLast ? t('wizard.finish') : t('wizard.next')}
      </button>
    </div>
  );
}

/** FirstStartPrompt is the small first-start dialog (VLT-IS-009 OD-41). */
export function FirstStartPrompt({ onStart, onLater }: { onStart: () => void; onLater: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useModal(ref);
  useLang();
  useEffect(() => {
    // Usability test u18, H6: the first start showed the Expert mode
    // (an old choice of the WebView) before the wizard. A new data folder
    // starts in the Simple mode (OD-53).
    void firstStartMode();
  }, []);
  return (
    <div class="prompt-overlay" ref={ref}>
      <div class="prompt-dialog" role="dialog" aria-labelledby="wiz-prompt-title" aria-modal="true">
        <h2 id="wiz-prompt-title">{t('wizard.prompt.title')}</h2>
        {/* Usability test u18, H6: the language choice was only in step
            10 of 11. The user can select it before the wizard. */}
        <LanguageChoice name="prompt-lang" />
        <div class="row">
          <button type="button" class="primary" onClick={onStart}>{t('wizard.prompt.start')}</button>
          <button type="button" onClick={onLater}>{t('wizard.prompt.later')}</button>
        </div>
      </div>
    </div>
  );
}

/**
 * SimSummary is the Simulation result of the wizard: one sentence with the
 * count of the scenarios, the note that nothing was shut down, and one line
 * for each scenario (usability test u18, K2: the step showed only the word
 * "passed").
 */
function SimSummary({ sim }: { sim: SimResult }) {
  const n = sim.scenarios?.length ?? 0;
  const passed = (sim.scenarios ?? []).filter((x) => x.pass).length;
  return (
    <div class={'wizard-sim msg ' + (sim.passed ? 'msg-ok' : 'msg-error')} role={sim.passed ? 'status' : 'alert'}>
      <p>{t(sim.passed ? 'wizard.sim.passed' : 'wizard.sim.failed', { passed, n })}</p>
      {n > 0 ? (
        <ul class="small">
          {sim.scenarios.map((x) => <li>{t('wizard.sim.row', { name: t('sim.s.' + x.name), result: t(x.pass ? 'sim.passed' : 'sim.failed') })}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

function PolicyStep({ elevated, onActivated }: { elevated: boolean; onActivated: () => void }) {
  const s = useStore(app);
  const p = s.policy;
  const [sim, setSim] = useState<SimResult | null>(null);
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    refreshPolicy();
  }, []);
  const info: PolicyInfo | null = p;
  async function simulate() {
    setBusy(true);
    setMsg(null);
    try {
      setSim(await api.simulate());
      refreshPolicy();
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    } finally {
      setBusy(false);
    }
  }
  async function activate() {
    setAsk(false);
    setBusy(true);
    setMsg(null);
    try {
      await api.activatePolicy();
      setMsg({ kind: 'ok', text: t('policy.activated') });
      refreshPolicy();
      onActivated();
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    } finally {
      setBusy(false);
    }
  }
  const settings = info?.settings;
  return (
    <section class="card" aria-labelledby="wiz-pol">
      <h3 id="wiz-pol">{t('wizard.step.policy')}</h3>
      <p>{t('wizard.policy.intro')}</p>
      {!settings ? <p>{t('common.loading')}</p> : (
        <dl class="kv">
          {FIELDS.map((f) => (
            <div>
              <dt>{t('policy.f.' + f.key)}</dt>
              <dd>{policyValueText(f, settings[f.key])}</dd>
            </div>
          ))}
        </dl>
      )}
      <p class="small">{t('wizard.policy.later')}</p>
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      <div class="row">
        <button type="button" disabled={!elevated || busy} onClick={() => void simulate()}>{t('policy.simulate')}</button>
        <button type="button" class="primary" disabled={!canActivate(info, elevated) || busy} onClick={() => setAsk(true)}>{t('policy.activate')}</button>
      </div>
      {sim ? <SimSummary sim={sim} /> : null}
      {(sim?.os_shutdown && !sim.os_shutdown.pass) || (info?.os_shutdown && !info.os_shutdown.pass) ? (
        <p role="alert" class="msg msg-error">{t('sim.os_shutdown.error')}</p>
      ) : null}
      {ask ? (
        <Confirm text={t('policy.activate.confirm')} confirmLabel={t('policy.activate')}
          onConfirm={() => void activate()} onCancel={() => setAsk(false)} />
      ) : null}
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

function TelegramStep({ elevated, onSaved }: { elevated: boolean; onSaved?: () => void }) {
  const [token, setToken] = useState('');
  const [code, setCode] = useState('');
  const [expires, setExpires] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  async function saveToken(e: Event) {
    e.preventDefault();
    // Live GUI test (finding 1): Save with an empty token did nothing.
    if (!token.trim()) {
      setMsg({ kind: 'error', text: t('notify.telegram.token.empty') });
      return;
    }
    try {
      await api.setSecret('telegram.token', token);
      setToken('');
      await api.setChannel('telegram', true, 'WARNING', {});
      // Live GUI test (finding 2): the Summary showed "Telegram:
      // Skipped" after the token was saved. The step stays open for the
      // pairing.
      onSaved?.();
      setMsg({ kind: 'ok', text: t('notify.secret.saved') });
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
    }
  }
  async function pair() {
    try {
      const r = await api.telegramPairStart();
      setCode(r.code ?? '');
      setExpires(r.expires);
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
    }
  }
  const active = !!expires && Date.parse(expires) > Date.now();
  return (
    <section class="card" aria-labelledby="wiz-tg">
      <h3 id="wiz-tg">{t('wizard.step.telegram')}</h3>
      <p>{t('wizard.notify.intro.telegram')}</p>
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      <form class="form" onSubmit={saveToken}>
        <label for="wiz-tg-token">{t('notify.telegram.token')}</label>
        <input id="wiz-tg-token" type="password" autoComplete="new-password" disabled={!elevated} value={token}
          placeholder={t('help.telegram.token.example')}
          onInput={(e) => setToken((e.target as HTMLInputElement).value)} />
        <HelpLine text={t('help.telegram.token')} more={t('help.telegram.token.more')} href={HELP_LINKS.telegram} />
        <button type="submit" disabled={!elevated}>{t('common.save')}</button>
      </form>
      <p>{t('notify.telegram.steps')}</p>
      <HelpLine text={t('help.telegram.pair')} more={t('help.telegram.pair.more')} />
      <button type="button" disabled={!elevated} onClick={() => void pair()}>{t('notify.telegram.pair.button')}</button>
      {active && code ? <p role="status" class="banner banner-info">{t('notify.telegram.code', { code, until: time(expires) })}</p> : null}
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

/** The e-mail values of the two e-mail steps (kept between the steps). */
const emailDraft = createStore({
  server: '', port: '465', security: 'tls', user: '', from: '', to: '', gmail: false,
});

function EmailServerStep({ elevated }: { elevated: boolean }) {
  const d = useStore(emailDraft);
  const set = (v: Partial<typeof d>) => emailDraft.set({ ...emailDraft.get(), ...v });
  return (
    <section class="card" aria-labelledby="wiz-em">
      <h3 id="wiz-em">{t('wizard.step.email')}</h3>
      <p>{t('wizard.notify.intro.email')}</p>
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      <button type="button" disabled={!elevated} onClick={() => set({ server: 'smtp.gmail.com', port: '465', security: 'tls', gmail: true })}>{t('notify.email.preset.gmail')}</button>
      {d.gmail ? <p class="note" role="note">{t('notify.email.gmail.help')}</p> : null}
      {d.gmail ? (
        <HelpLine text={t('help.email.gmail')} more={t('help.email.gmail.more')} href={HELP_LINKS.gmail} />
      ) : (
        <HelpLine text={t('help.email.server')} more={t('help.email.server.more')} />
      )}
      <div class="form">
        <label for="wiz-em-server">{t('notify.email.server')}</label>
        <input id="wiz-em-server" disabled={!elevated} value={d.server} autoComplete="off" placeholder={t('help.email.server.example')} onInput={(e) => set({ server: (e.target as HTMLInputElement).value })} />
        <label for="wiz-em-port">{t('notify.email.port')}</label>
        <input id="wiz-em-port" type="number" disabled={!elevated} value={d.port} placeholder="465" onInput={(e) => set({ port: (e.target as HTMLInputElement).value })} />
        <label for="wiz-em-sec">{t('notify.email.security')}</label>
        <select id="wiz-em-sec" disabled={!elevated} value={d.security} onChange={(e) => set({ security: (e.target as HTMLSelectElement).value })}>
          <option value="tls">{t('notify.email.security.tls')}</option>
          <option value="starttls">{t('notify.email.security.starttls')}</option>
        </select>
      </div>
      <p class="note">{t('wizard.email.next')}</p>
    </section>
  );
}

function EmailAccountStep({ elevated, onSaved, onTested }: { elevated: boolean; onSaved: () => void; onTested?: (sent: boolean) => void }) {
  const d = useStore(emailDraft);
  const set = (v: Partial<typeof d>) => emailDraft.set({ ...emailDraft.get(), ...v });
  const [password, setPassword] = useState('');
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  async function save(e: Event) {
    e.preventDefault();
    const receivers = d.to.split(/\n/).map((x) => x.trim()).filter((x) => x !== '');
    try {
      await api.setChannel('email', true, 'WARNING', {
        server: d.server, port: Number(d.port), security: d.security, user: d.user, from: d.from, to: receivers,
      });
      if (password) {
        await api.setSecret('smtp.password', password);
        setPassword('');
      }
      setSaved(true);
      onSaved();
      setMsg({ kind: 'ok', text: t('notify.saved') });
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
    }
  }
  async function test() {
    setMsg(null);
    try {
      await api.channelTest('email');
      setMsg({ kind: 'ok', text: t('notify.test.sent') });
      onTested?.(true);
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
      onTested?.(false);
    }
  }
  return (
    <section class="card" aria-labelledby="wiz-em2">
      <h3 id="wiz-em2">{t('wizard.step.email2')}</h3>
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      <form class="form" onSubmit={save}>
        <label for="wiz-em-user">{t('notify.email.user')}</label>
        <input id="wiz-em-user" disabled={!elevated} value={d.user} autoComplete="username" placeholder={t('help.email.user.example')} onInput={(e) => set({ user: (e.target as HTMLInputElement).value })} />
        <label for="wiz-em-pw">{t('notify.email.password')}</label>
        <input id="wiz-em-pw" type="password" autoComplete="new-password" disabled={!elevated} value={password}
          placeholder={t('help.email.password.example')}
          onInput={(e) => setPassword((e.target as HTMLInputElement).value)} />
        <label for="wiz-em-from">{t('notify.email.from')}</label>
        <input id="wiz-em-from" disabled={!elevated} value={d.from} autoComplete="off" onInput={(e) => set({ from: (e.target as HTMLInputElement).value })} />
        <label for="wiz-em-to">{t('notify.email.to')}</label>
        <textarea id="wiz-em-to" rows={2} disabled={!elevated} value={d.to} onInput={(e) => set({ to: (e.target as HTMLTextAreaElement).value })} />
        <div class="row">
          <button type="submit" disabled={!elevated}>{t('common.save')}</button>
          <button type="button" disabled={!elevated || !saved} onClick={() => void test()}>{t('notify.test')}</button>
        </div>
      </form>
      {d.gmail ? <p class="hint">{t('help.email.gmail')}</p> : null}
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

/**
 * VALUES_WAIT_MS is the longest time that the "Live values" step shows
 * the loading text. After it, the step shows the state ("No data") and
 * the wait note, as before.
 */
export const VALUES_WAIT_MS = 15_000;

/**
 * valuesLoading reports whether the "Live values" step shows the loading
 * text: no live value yet, the wait time is not over, and the
 * communication is not lost. The values include the temperature when
 * the UPS sends it (Q1).
 */
export function valuesLoading(st: StatusPush | null, waitOver: boolean): boolean {
  if (waitOver) return false;
  if (Object.keys(liveValues(st)).length > 0) return false;
  // No status yet, vltd looks for the UPS, or the UPS is found and the
  // first sample has not come. A lost communication shows at once.
  return !st || modeOf(st) === 'unknown' || (st.device?.state === 'connected' && !st.ups?.comm_lost);
}

/** typedPinForm is the form of the PIN step when a PIN field has text. */
export function typedPinForm(root: HTMLElement | null): HTMLFormElement | null {
  const form = root?.querySelector<HTMLFormElement>('section.pin form') ?? null;
  if (!form) return null;
  return [...form.querySelectorAll('input')].some((i) => i.value !== '') ? form : null;
}

/** submitForm sends the submit event of form (the same as its button). */
function submitForm(form: HTMLFormElement): void {
  if (typeof form.requestSubmit === 'function') form.requestSubmit();
  else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
}

/**
 * telegramSummary is the Summary text of Telegram. "Yes" only when a chat
 * is paired (usability test u18, H5). chats null: the state is not known.
 */
export function telegramSummary(saved: boolean, chats: number | null): string {
  if (!saved) return t('wizard.summary.skipped');
  if (chats === null) return t('wizard.summary.saved');
  return chats > 0 ? t('wizard.summary.yes') : t('wizard.summary.telegram.nochat');
}

/**
 * emailSummary is the Summary text of e-mail. "Yes" only after a test
 * message was sent (usability test u18, H5).
 */
export function emailSummary(saved: boolean, test: 'sent' | 'failed' | ''): string {
  if (!saved) return t('wizard.summary.skipped');
  if (test === 'sent') return t('wizard.summary.email.sent');
  if (test === 'failed') return t('wizard.summary.email.failed');
  return t('wizard.summary.email.untested');
}

export function Wizard({ first = false, portable = false, startAt, onDone }: { first?: boolean; portable?: boolean; startAt?: Step; onDone?: () => void }) {
  const s = useStore(app);
  const uiMode = useStore(ui).mode;
  const elevated = !!s.auth?.elevated;
  const start: Step = startAt || (first && !s.auth?.pin_set ? 'pin' : 'port');
  const [step, setStep] = useState<Step>(start);
  const [res, setRes] = useState<WizardResult>({ ...EMPTY, pin: !!s.auth?.pin_set });
  const [modem, setModem] = useState<'yes' | 'no' | ''>('');
  const [portName, setPortName] = useState('');
  const [valuesWaitOver, setValuesWaitOver] = useState(false);
  const [tgChats, setTgChats] = useState<number | null>(null);
  useEffect(() => {
    // Usability test u18, H5: the Summary said "Yes" for Telegram with no
    // paired chat. Read the real state of the channel for the Summary.
    if (step !== 'summary' || !res.telegram) return;
    let stop = false;
    setTgChats(null);
    void api.channels().then((l) => {
      const tg = l?.channels?.find((c) => c.name === 'telegram');
      if (!stop) setTgChats(tg ? tg.chats : null);
    }, () => undefined);
    return () => {
      stop = true;
    };
  }, [step, res.telegram]);
  useEffect(() => {
    // First start: Simple is preselected unless ui.mode is stored (OD-53).
    if (first) void firstStartMode();
  }, [first]);
  useEffect(() => {
    if (step !== 'values') return;
    setValuesWaitOver(false);
    const id = setTimeout(() => setValuesWaitOver(true), VALUES_WAIT_MS);
    return () => clearTimeout(id);
  }, [step]);
  const pinOptional = portable;
  // Steps that change Settings need the elevated state (OD-51).
  const needPIN = !!s.auth?.pin_set && !elevated && (step === 'port' || step === 'scan' || step === 'policy' || step === 'telegram' || step === 'email' || step === 'email2');
  const overlay = useRef<HTMLDivElement>(null);
  useModal(overlay);

  function go(next: Step) {
    setStep(next);
  }
  function idx() {
    return STEPS.indexOf(step);
  }
  function back() {
    if (step === 'pin') return;
    if (step === 'port' && !first) {
      onDone?.();
      return;
    }
    go(STEPS[idx() - 1]);
  }
  function skip() {
    if (step === 'pin' && !pinOptional) return;
    if (step === 'modem') setRes((r) => ({ ...r, modem: 'skip' }));
    go(STEPS[Math.min(idx() + 1, STEPS.length - 1)]);
  }
  function next() {
    go(STEPS[Math.min(idx() + 1, STEPS.length - 1)]);
  }

  function footerNext() {
    if (step === 'summary') {
      onDone?.();
      return;
    }
    if (step === 'values') {
      setRes((r) => ({ ...r, values: true }));
    }
    if (step === 'modem') {
      if (!modem) return;
      setRes((r) => ({ ...r, modem: modem as 'yes' | 'no' }));
    }
    if (step === 'pin' && !s.auth?.pin_set) {
      // Usability test u18, H2: a typed PIN is saved with Next, as with
      // "Set PIN". The PIN checks and their messages are the same. Only
      // empty PIN fields skip the step (portable mode).
      const form = typedPinForm(overlay.current);
      if (form) {
        submitForm(form);
        return;
      }
      if (pinOptional) skip();
      return;
    }
    next();
  }

  return (
    <div class="wizard-overlay" ref={overlay}>
      <div class="wizard-dialog" role="dialog" aria-labelledby="wiz-title" aria-modal="true">
      <header>
        <div class="wizard-head">
          <h2 id="wiz-title">{t('wizard.title')}</h2>
          <StepIndicator step={step} />
        </div>
        <p class="intro">{t('wizard.progress', { n: STEPS.indexOf(step) + 1, total: STEPS.length, title: t('wizard.step.' + step) })}</p>
      </header>
      <div class="wizard-body">

      {needPIN ? (
        // OD-51 (VLT-IS-011): the lock screen never covers the wizard. A
        // step that needs the elevated state shows the PIN field here.
        <section class="card wizard-unlock" aria-labelledby="wiz-unlock">
          <h3 id="wiz-unlock">{t('login.title')}</h3>
          <p>{t('wizard.unlock.intro')}</p>
          <Login blockUntil={s.auth?.block_until} onDone={() => refreshAuth()} />
        </section>
      ) : null}

      {step === 'pin' ? (
        <>
          {pinOptional ? <p>{t('wizard.pin.help')}</p> : null}
          <SetPin nested onDone={() => {
            setRes((r) => ({ ...r, pin: true }));
            refreshAuth();
            next();
          }} />
        </>
      ) : null}

      {step === 'port' ? (
        <>
          <p class="intro">{t('wizard.port.intro')}</p>
          <Ports part="select" elevated={elevated} onUsed={() => {
            void api.deviceStatus().then((d) => {
              const n = d?.profile?.port || d?.config?.serial_port || '';
              setPortName(n);
              setRes((r) => ({ ...r, port: n }));
            }, () => undefined);
          }} />
          <p class="small">{t('wizard.port.sim')}</p>
          <div class="row">
            <button type="button" disabled={!elevated} onClick={() => {
              void api.setDeviceSettings({ 'device.transport': 'demo' }).then(() => {
                setPortName(t('device.transport.demo'));
                setRes((r) => ({ ...r, port: t('device.transport.demo') }));
              }, () => undefined);
            }}>{t('device.transport.demo')}</button>
            <button type="button" disabled={!elevated} onClick={() => {
              void api.setDeviceSettings({ 'device.transport': 'test' }).then(() => {
                setPortName(t('device.transport.test'));
                setRes((r) => ({ ...r, port: t('device.transport.test') }));
              }, () => undefined);
            }}>{t('device.transport.test')}</button>
          </div>
          {res.port || portName ? <p role="status">{t('wizard.port.selected', { port: res.port || portName })}</p> : null}
        </>
      ) : null}

      {step === 'scan' ? (
        <>
          <HelpLine text={t('wizard.scan.intro')} more={t('device.scan.explain') + ' ' + t('device.scan.why')} />
          <Ports part="scan" elevated={elevated} onUsed={() => undefined} />
        </>
      ) : null}

      {step === 'interface' ? (
        // VLT-IS-011 TASK 03-00-00-003: the wizard asks for the mode (OD-53).
        <section class="card" aria-labelledby="wiz-ui">
          <h3 id="wiz-ui">{t('wizard.step.interface')}</h3>
          <p>{t('wizard.interface.intro')}</p>
          <LanguageChoice name="wiz-ui-lang" />
          <ModeChoice name="wiz-ui-mode" />
          <ScaleChoice id="wiz-ui-scale" />
        </section>
      ) : null}

      {step === 'values' ? (
        <section class="card" aria-labelledby="wiz-val">
          <h3 id="wiz-val">{t('wizard.step.values')}</h3>
          <p>{t('wizard.values.intro')}</p>
          {valuesLoading(s.status, valuesWaitOver) ? (
            <p role="status" aria-live="polite" class="note">{t('wizard.values.loading')}</p>
          ) : (
            <>
              <ModeView mode={modeOf(s.status)} />
              <Values s={s.status} />
              {s.status?.device?.state !== 'connected' ? <p class="note">{t('wizard.values.wait')}</p> : null}
            </>
          )}
          <BatteryDateField elevated={elevated} />
        </section>
      ) : null}

      {step === 'policy' ? (
        <>
          <PolicyStep elevated={elevated} onActivated={() => setRes((r) => ({ ...r, policy: true }))} />
        </>
      ) : null}

      {step === 'telegram' ? (
        <TelegramStep elevated={elevated} onSaved={() => setRes((r) => ({ ...r, telegram: true }))} />
      ) : null}

      {step === 'email' ? <EmailServerStep elevated={elevated} /> : null}

      {step === 'email2' ? (
        <EmailAccountStep elevated={elevated} onSaved={() => setRes((r) => ({ ...r, email: true, emailTest: '' }))}
          onTested={(sent) => setRes((r) => ({ ...r, emailTest: sent ? 'sent' : 'failed' }))} />
      ) : null}

      {step === 'modem' ? (
        <section class="card" aria-labelledby="wiz-modem">
          <h3 id="wiz-modem">{t('wizard.step.modem')}</h3>
          <fieldset class="radio">
            <legend>{t('wizard.modem.question')}</legend>
            <label class="check">
              <input type="radio" name="modem" checked={modem === 'yes'} onChange={() => setModem('yes')} /> {t('wizard.modem.yes')}
            </label>
            <label class="check">
              <input type="radio" name="modem" checked={modem === 'no'} onChange={() => setModem('no')} /> {t('wizard.modem.no')}
            </label>
          </fieldset>
          {modem === 'no' ? (
            <p class="banner banner-warn" role="note">
              <span aria-hidden="true">⚠</span> {t('wizard.modem.warn')}
            </p>
          ) : null}
        </section>
      ) : null}

      {step === 'summary' ? (
        <section class="card" aria-labelledby="wiz-sum">
          <h3 id="wiz-sum">{t('wizard.step.summary')}</h3>
          <dl class="kv">
            <div><dt>{t('wizard.step.pin')}</dt><dd>{res.pin ? t('wizard.summary.yes') : t('wizard.summary.no')}</dd></div>
            <div><dt>{t('wizard.summary.port')}</dt><dd>{res.port || t('wizard.summary.skipped')}</dd></div>
            <div><dt>{t('wizard.step.values')}</dt><dd>{res.values ? t('wizard.summary.yes') : t('wizard.summary.skipped')}</dd></div>
            <div><dt>{t('wizard.step.policy')}</dt><dd>{res.policy ? t('wizard.summary.active') : t('wizard.summary.skipped')}</dd></div>
            <div><dt>{t('wizard.step.telegram')}</dt><dd>{telegramSummary(res.telegram, tgChats)}</dd></div>
            <div><dt>{t('notify.channel.email')}</dt><dd>{emailSummary(res.email, res.emailTest ?? '')}</dd></div>
            <div><dt>{t('wizard.step.modem')}</dt><dd>
              {res.modem === 'yes' ? t('wizard.modem.yes') : res.modem === 'no' ? t('wizard.modem.no') : t('wizard.summary.skipped')}
            </dd></div>
            <div><dt>{t('wizard.step.interface')}</dt><dd>{t('mode.ui.' + uiMode)}</dd></div>
          </dl>
          {res.modem === 'no' ? (
            <p class="banner banner-warn" role="note">
              <span aria-hidden="true">⚠</span> {t('wizard.modem.warn')}
            </p>
          ) : null}
        </section>
      ) : null}
      </div>
      <Nav
        step={step}
        first={first}
        pinOptional={pinOptional}
        pinSet={!!s.auth?.pin_set || res.pin}
        modemReady={!!modem}
        onBack={back}
        onSkip={skip}
        onNext={footerNext}
      />
      </div>
    </div>
  );
}
