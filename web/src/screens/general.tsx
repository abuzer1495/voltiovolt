// SPDX-License-Identifier: AGPL-3.0-or-later
// General screen (TASK 03-00-00-007 step 2): language, theme, About.
// VLT-IS-006 Q-IA-1: vltd saves ui.language without the elevated state
// (a set PIN is necessary).
import { useEffect, useState } from 'preact/hooks';
import { api, errorCode, type AboutInfo } from '../api';
import { errText } from '../components';
import { HelpLine } from '../help';
import { DASH } from '../format';
import { lang, setLang, t, type Lang } from '../i18n';
import { SetPin, fieldValue } from './pin';
import { ModeChoice } from './simple';
import { ScaleChoice } from './scalechoice';
import { startWizard } from './wizard';
import { app, refreshAuth } from '../state';
import { useStore } from '../store';

export function General() {
  const [about, setAbout] = useState<AboutInfo | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const auth = useStore(app).auth;
  const [pinRemoved, setPinRemoved] = useState(false);
  const [logon, setLogon] = useState(false);
  useEffect(() => {
    void api.about().then(async (a) => {
      setAbout(a);
      if (a.mode === 'portable') {
        try { setLogon(await api.startAtLogon()); } catch { /* hide errors: switch stays off */ }
      }
    }, () => undefined);
  }, []);
  async function chooseLogon(on: boolean) {
    setMsg(null);
    try {
      await api.setStartAtLogon(on);
      setLogon(on);
      setMsg({ kind: 'ok', text: t('general.startAtLogon.saved') });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    }
  }
  return (
    <div class="screen">
      <h2>{t('nav.general')}</h2>
      <LanguageSettings />
      <section class="card" aria-labelledby="mode-title">
        <h3 id="mode-title">{t('mode.ui.title')}</h3>
        <ModeChoice />
      </section>
      <section class="card" aria-labelledby="scale-title">
        <h3 id="scale-title">{t('scale.title')}</h3>
        <ScaleChoice />
      </section>
      <section class="card">
        <h3>{t('general.theme')}</h3>
        <p>{t('general.theme.os')}</p>
      </section>
      {about?.mode === 'portable' ? (
        <section class="card" aria-labelledby="logon-title">
          <h3 id="logon-title">{t('general.startAtLogon')}</h3>
          <label class="check">
            <input type="checkbox" checked={logon} onChange={(e) => void chooseLogon((e.target as HTMLInputElement).checked)} />
            {t('general.startAtLogon')}
          </label>
          <p id="logon-help">{t('general.startAtLogon.help')}</p>
          {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
        </section>
      ) : null}
      {about?.mode === 'portable' && !auth?.pin_set ? (
        <SetPin nested onDone={() => refreshAuth()} />
      ) : null}
      {about?.mode === 'portable' && (auth?.pin_set || pinRemoved) ? (
        <section class="card" aria-labelledby="pin-title">
          <RemovePin onDone={() => setPinRemoved(true)} />
        </section>
      ) : null}
      <section class="card" aria-labelledby="wiz-title">
        <h3 id="wiz-title">{t('wizard.title')}</h3>
        <p>{t('wizard.general.intro')}</p>
        <button type="button" onClick={() => startWizard()}>{t('wizard.general.start')}</button>
      </section>
      {about?.data_dir ? (
        <section class="card" aria-labelledby="data-dir-title">
          <h3 id="data-dir-title">{t('general.dataDir')}</h3>
          <p><code class="selectable">{about.data_dir}</code></p>
          <p id="data-dir-help">{t('general.dataDir.help')}</p>
          <HelpLine text={t('help.dataDir')} />
        </section>
      ) : null}
      <section class="card" aria-labelledby="about-title">
        <h3 id="about-title">{t('general.about')}</h3>
        <dl class="kv">
          <div><dt>{t('about.version')}</dt><dd class="selectable">{about?.version ?? DASH}</dd></div>
          <div><dt>{t('about.vltd')}</dt><dd>{about?.vltd_version || DASH}</dd></div>
          <div><dt>{t('about.protocol')}</dt><dd>{about?.protocol || DASH}</dd></div>
          <div><dt>{t('about.license')}</dt><dd>
            {about?.license ?? DASH}{' '}
            {about ? <button type="button" title={about.license_url} onClick={() => void api.openLicense()}>{t('about.open.license')}</button> : null}
          </dd></div>
          <div><dt>{t('about.docs')}</dt><dd>
            {about ? <button type="button" title={about.docs} onClick={() => void api.openDocs()}>{t('about.open.docs')}</button> : DASH}
          </dd></div>
          <div><dt>{t('about.source')}</dt><dd>
            {about ? (
              <>
                <code>{about.source}</code>{' '}
                <button type="button" title={about.source} onClick={() => void api.openSource()}>{t('about.open')}</button>
              </>
            ) : DASH}
          </dd></div>
        </dl>
      </section>
    </div>
  );
}

/**
 * RemovePin removes the PIN after the current PIN (General and Security
 * screens, portable mode). After the removal it shows only the success
 * message. The parent keeps the section visible with onDone, because
 * auth.pin_set is then false. The header lock state changes at once:
 * without a PIN there is no lock.
 */
export function RemovePin({ onDone }: { onDone?: () => void } = {}) {
  const [pin, setPin] = useState('');
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  async function submit(e: Event) {
    e.preventDefault();
    const value = fieldValue(e, 'rm-pin');
    setPin(value);
    setMsg(null);
    setBusy(true);
    try {
      await api.removePIN(value);
      setPin('');
      setMsg({ kind: 'ok', text: t('pin.remove.done') });
      setDone(true);
      onDone?.();
      // The PIN is removed: the header shows no lock at once. Without a PIN
      // vltd gives all functions (elevated). refreshAuth then reads the state.
      const a = app.get().auth;
      if (a) app.set({ auth: { ...a, pin_set: false, elevated: true, block_until: undefined } });
      refreshAuth();
    } catch (err) {
      setMsg({ kind: 'error', text: errText(errorCode(err)) });
    } finally {
      setBusy(false);
    }
  }
  if (done) {
    return (
      <>
        <h3 id="pin-title">{t('pin.remove.title')}</h3>
        {/* The form above can change at the same time (Set PIN appears),
            so the message can be out of view: scroll it into view
            (usability test u13, finding 10). */}
        <p role="status" class="msg msg-ok" ref={(el) => el?.scrollIntoView?.({ block: 'nearest' })}>{t('pin.remove.done')}</p>
      </>
    );
  }
  return (
    <>
      <h3 id="pin-title">{t('pin.remove.title')}</h3>
      <p>{t('pin.remove.intro')}</p>
      <form onSubmit={submit}>
        <label for="rm-pin">{t('pin.label')}</label>
        <input id="rm-pin" name="pin" type="password" autoComplete="current-password" value={pin}
          onInput={(e) => setPin((e.target as HTMLInputElement).value)}
          onChange={(e) => setPin((e.target as HTMLInputElement).value)} />
        <button type="submit" disabled={busy}>{t('pin.remove.button')}</button>
      </form>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </>
  );
}

/**
 * LanguageChoice is the en/tr choice. The language changes at once; it
 * is saved as a Setting when the change is allowed. Used by General,
 * the Simple settings panel and the wizard step "Interface" (GUI row 2).
 */
export function LanguageChoice({ name = 'lang' }: { name?: string }) {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  async function choose(l: Lang) {
    setLang(l);
    setMsg(null);
    try {
      await api.setLanguage(l);
      setMsg({ kind: 'ok', text: t('general.lang.saved') });
    } catch (e) {
      const c = errorCode(e);
      setMsg({ kind: 'error', text: c === 'not_elevated' || c === 'pin_not_set' ? t('general.lang.notsaved') : errText(c) });
    }
  }
  return (
    <>
      <fieldset class="radio">
        <legend>{t('general.lang')}</legend>
        <label class="check"><input type="radio" name={name} checked={lang() === 'tr'} onChange={() => void choose('tr')} /> {t('lang.tr')}</label>
        <label class="check"><input type="radio" name={name} checked={lang() === 'en'} onChange={() => void choose('en')} /> {t('lang.en')}</label>
      </fieldset>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </>
  );
}

/** LanguageSettings is the language choice (General, and the Simple settings panel). */
export function LanguageSettings() {
  return (
    <section class="card" aria-labelledby="lang-title">
      <h3 id="lang-title">{t('general.lang')}</h3>
      <LanguageChoice />
    </section>
  );
}
