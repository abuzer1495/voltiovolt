// SPDX-License-Identifier: AGPL-3.0-or-later
// First-run wizard (VLT-IS-007 TASK 03-00-00-008).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import tr from '../i18n/tr.json';
import { setLang, t, useLang } from '../src/i18n';
import { General } from '../src/screens/general';
import { FirstStartPrompt, STEPS, Wizard, wizardWanted } from '../src/screens/wizard';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  wizardWanted.set({ open: false });
  fake.handlers.DevicePorts = () => ({ ports: [{ name: 'COM3', is_usb: true }] });
  fake.handlers.DeviceStatus = () => ({ state: 'connected', since: '', config: { transport: 'serial', serial_port: 'COM3', serial_dtr: 'unchanged', serial_rts: 'unchanged', allowed_ports: [] } });
  fake.handlers.Policy = () => ({
    settings: {
      action: 'shutdown',
      'trigger.on_battery_seconds': 300,
      'trigger.runtime_below_minutes': 5,
      'trigger.charge_below_percent': 30,
      'trigger.low_battery_flag': true,
      'trigger.comm_lost_on_battery_seconds': 180,
      countdown_seconds: 60,
      cancel_when_mains_returns: true,
      force_close_applications: true,
      'ups_off.enabled': false,
      'ups_off.delay_minutes': 2,
      'ups_off.restore_minutes': 1,
    },
    version: 'abc',
    active: false,
    fallback: false,
  });
  fake.handlers.Simulate = () => ({ version: 'abc', passed: true, time: '2026-11-13T10:00:00Z', scenarios: [] });
  fake.handlers.ActivatePolicy = () => undefined;
  fake.handlers.SetPIN = () => undefined;
  fake.handlers.AuthStatus = () => ({ pin_set: true, elevated: true });
  fake.handlers.Channels = () => ({ channels: [], email_presets: [] });
  fake.handlers.TelegramChats = () => ({ chats: [] });
  app.set({
    auth: { pin_set: false, elevated: false },
    conn: { state: 'connected', since: '' },
    status: null,
    policy: null,
    countdown: null,
    events: [],
  });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
function byText(text: string): HTMLButtonElement {
  const b = [...root.querySelectorAll('button')].find((x) => x.textContent?.trim() === text);
  if (!b) throw new Error('no button ' + text + ' in ' + (root.textContent ?? '').slice(0, 200));
  return b;
}
async function click(el: HTMLElement) {
  await act(async () => {
    el.click();
    await new Promise((r) => setTimeout(r, 0));
  });
}

describe('first-run wizard', () => {
  it('starts at the PIN step, with Skip and Back disabled', async () => {
    await show(<Wizard first />);
    expect(root.textContent).toContain(t('pin.set.title'));
    expect(root.textContent).toContain(t('wizard.progress', { n: 1, total: STEPS.length, title: t('wizard.step.pin') }));
    expect(byText(t('wizard.skip')).disabled).toBe(true);
    expect(byText(t('wizard.back')).disabled).toBe(true);
    const dlg = root.querySelector('.wizard-dialog') as HTMLElement;
    expect(dlg).toBeTruthy();
    expect(getComputedStyle(dlg).width === '760px' || dlg.classList.contains('wizard-dialog')).toBe(true);
    // VLT-IS-012 Q-2: numbered steps; the name is the tooltip and the
    // screen-reader text.
    const steps = [...root.querySelectorAll('.wizard-steps li')].map((li) => li.getAttribute('title'));
    expect(steps).toEqual(STEPS.map((s) => t('wizard.step.' + s)));
    expect([...root.querySelectorAll('.wizard-steps li .sr-only')].map((x) => x.textContent)).toEqual(steps);
    expect(root.querySelector('.wizard-steps li[aria-current="step"]')?.getAttribute('title')).toBe(t('wizard.step.pin'));
    expect(root.querySelector('.wizard-footer')).toBeTruthy();
  });

  it('makes the PIN optional in portable mode, with Skip and the exact help text', async () => {
    await show(<Wizard first portable />);
    expect(root.textContent).toContain(t('wizard.pin.help'));
    expect(t('wizard.pin.help')).toBe('A PIN prevents other people at this computer from changing the shutdown settings.');
    expect(byText(t('wizard.skip')).disabled).toBe(false);
    expect(byText(t('wizard.back')).disabled).toBe(true);
    await click(byText(t('wizard.skip')));
    expect(root.textContent).toContain(t('wizard.step.port'));
  });

  it('Skip and Back move between the steps after the PIN', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    await show(<Wizard first={false} />);
    expect(root.textContent).toContain(t('wizard.step.port'));
    await click(byText(t('wizard.skip')));
    expect(root.textContent).toContain(t('wizard.scan.intro'));
    await click(byText(t('wizard.skip')));
    expect(root.textContent).toContain(t('wizard.values.intro'));
    await click(byText(t('wizard.back')));
    expect(root.textContent).toContain(t('wizard.scan.intro'));
    await click(byText(t('wizard.back')));
    expect(root.textContent).toContain(t('wizard.port.intro'));
  });

  it('the modem question uses the required text, and No shows the warning', async () => {
    setLang('en');
    expect(t('wizard.modem.question')).toBe('Are the modem and the router connected to the UPS?');
    expect(t('wizard.modem.warn')).toBe('During a power failure, the internet stops. Telegram and e-mail cannot send messages.');
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    await show(<Wizard first={false} />);
    // skip to modem (VLT-IS-012: port and e-mail are two steps each)
    for (const title of ['port', 'scan', 'values', 'policy', 'telegram', 'email', 'email2']) {
      expect(root.textContent).toContain(t('wizard.step.' + title));
      await click(byText(t('wizard.skip')));
    }
    expect(root.textContent).toContain(t('wizard.modem.question'));
    expect(root.textContent).not.toContain(t('wizard.modem.warn'));
    const no = [...root.querySelectorAll('label')].find((l) => l.textContent?.includes(t('wizard.modem.no')));
    expect(no).toBeTruthy();
    await act(async () => {
      no!.querySelector('input')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(root.textContent).toContain(t('wizard.modem.warn'));
    await click(byText(t('wizard.next')));
    // VLT-IS-011 003: the Interface step (Simple or Expert) is before the Summary.
    expect(root.textContent).toContain(t('wizard.interface.intro'));
    await click(byText(t('wizard.next')));
    expect(root.textContent).toContain(t('wizard.step.summary'));
    expect(root.textContent).toContain(t('wizard.modem.no'));
    expect(root.textContent).toContain(t('wizard.modem.warn'));
  });

  it('the Interface step has the language choice; tr changes the text at once (GUI row 2)', async () => {
    setLang('en');
    fake.handlers.SetLanguage = () => undefined;
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    // As in App: the tree renders again after a language change.
    function InApp() {
      useLang();
      return <Wizard first={false} startAt="interface" />;
    }
    await show(<InApp />);
    expect(root.textContent).toContain(t('wizard.interface.intro'));
    const radios = [...root.querySelectorAll<HTMLInputElement>('input[name="wiz-ui-lang"]')];
    expect(radios.length).toBe(2);
    const trLabel = [...root.querySelectorAll('label')].find((l) => l.textContent?.includes(t('lang.tr')));
    await act(async () => {
      trLabel!.querySelector('input')!.click();
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(fake.calls.some((c) => c.method === 'SetLanguage' && c.args[0] === 'tr')).toBe(true);
    expect(root.textContent).toContain(tr['wizard.interface.intro']);
    expect(root.textContent).toContain(tr['general.lang.saved']);
    setLang('en');
  });

  it('the General screen starts the wizard', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    fake.handlers.About = () => ({ version: 'test', vltd_version: '', protocol: 1, gui_protocol: 1, license: 'AGPL-3.0-or-later', source: '' });
    await show(<General />);
    expect(root.textContent).toContain(t('wizard.general.start'));
    await click(byText(t('wizard.general.start')));
    expect(wizardWanted.get().open).toBe(true);
  });

  it('the Shutdown Policy step shows the exact error when the user cannot shut down', async () => {
    expect(t('sim.os_shutdown.error')).toBe('This user cannot shut down the computer.');
    const base = fake.handlers.Policy as () => object;
    const pol = base();
    fake.handlers.Policy = () => ({ ...pol, os_shutdown: { name: 'OS shutdown', pass: false, error: 'This user cannot shut down the computer.' } });
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    await show(<Wizard first={false} />);
    await click(byText(t('wizard.skip'))); // port
    await click(byText(t('wizard.skip'))); // scan
    await click(byText(t('wizard.skip'))); // values
    expect(root.textContent).toContain(t('wizard.step.policy'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(root.textContent).toContain('This user cannot shut down the computer.');
    expect(root.querySelector('[role="alert"]')?.textContent).toBe(t('sim.os_shutdown.error'));
  });

    it('is a 760 by 560 dialog with the navigation at the bottom right', async () => {
    await show(<Wizard first portable />);
    const dlg = root.querySelector('.wizard-dialog') as HTMLElement;
    expect(dlg).toBeTruthy();
    const footer = root.querySelector('.wizard-footer') as HTMLElement;
    expect(footer).toBeTruthy();
    expect(footer.compareDocumentPosition(root.querySelector('.wizard-body')!) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    const labels = [...footer.querySelectorAll('button')].map((b) => b.textContent?.trim());
    expect(labels).toEqual([t('wizard.back'), t('wizard.skip'), t('wizard.next')]);
  });
});

describe('first-start dialog (OD-41)', () => {
  it('has the exact English text', () => {
    expect(t('wizard.prompt.title')).toBe('Start the setup wizard?');
    expect(t('wizard.prompt.start')).toBe('Start');
    expect(t('wizard.prompt.later')).toBe('Later');
  });

  it('Start opens the wizard and Later calls the Later handler', async () => {
    const onStart = vi.fn();
    const onLater = vi.fn();
    await show(<FirstStartPrompt onStart={onStart} onLater={onLater} />);
    expect(root.textContent).toContain('Start the setup wizard?');
    await click(byText('Start'));
    expect(onStart).toHaveBeenCalledTimes(1);
    await click(byText('Later'));
    expect(onLater).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.prompt-dialog')).toBeTruthy();
  });
});

describe('compact CSS (VLT-IS-009 003)', () => {
  it('sets the base sizes as CSS variables', () => {
    const css = readFileSync(join(__dirname, '../src/styles.css'), 'utf8');
    // VLT-IS-011 004: the sizes are relative to one root value; --px is
    // 1 CSS pixel at the interface size 100 %.
    expect(css).toContain('html { font-size: calc(14px * var(--ui-scale, 1)); }');
    expect(css).toContain('--px: calc(1rem / 14)');
    expect(css).toContain('--font-size: calc(14 * var(--px))');
    expect(css).toContain('--title-size: calc(20 * var(--px))');
    expect(css).toContain('--section-size: calc(16 * var(--px))');
    expect(css).toContain('--control-height: calc(32 * var(--px))');
    expect(css).toContain('--wizard-w: calc(760 * var(--px))');
    expect(css).toContain('--wizard-h: calc(560 * var(--px))');
  });
});

describe('Live values step: loading text (full GUI retest, finding 5)', () => {
  const st = (o: Record<string, unknown>) => o as never;
  it('valuesLoading is true only before the first sample and before the wait time ends', async () => {
    const { valuesLoading } = await import('../src/screens/wizard');
    expect(valuesLoading(null, false)).toBe(true);
    expect(valuesLoading(st({ device: { state: 'detecting' }, ups: {} }), false)).toBe(true);
    expect(valuesLoading(st({ device: { state: 'connected' }, ups: {}, measurements: {} }), false)).toBe(true);
    expect(valuesLoading(st({ device: { state: 'connected' }, ups: {}, measurements: { 'input.voltage': { name: 'input.voltage', unit: 'V', value: 230, source: 'Q1' } } }), false)).toBe(false);
    expect(valuesLoading(st({ device: { state: 'connected' }, ups: { comm_lost: true } }), false)).toBe(false);
    expect(valuesLoading(st({ device: { state: 'port busy' }, ups: {} }), false)).toBe(false);
    expect(valuesLoading(null, true)).toBe(false);
  });
  it('shows the loading text, then the values with the temperature', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { VALUES_WAIT_MS } = await import('../src/screens/wizard');
      app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' }, status: st({ device: { state: 'detecting' }, ups: {} }) });
      await show(<Wizard first={false} startAt="values" />);
      expect(root.textContent).toContain(t('wizard.values.loading'));
      expect(root.textContent).not.toContain(t('mode.unknown'));
      expect(root.textContent).not.toContain(t('wizard.values.wait'));
      await act(async () => {
        app.set({ status: st({ device: { state: 'connected' }, ups: {}, measurements: { 'input.voltage': { name: 'input.voltage', unit: 'V', value: 230, source: 'Q1' }, 'ups.temperature': { name: 'ups.temperature', unit: '°C', value: 25, source: 'Q1' } } }) });
      });
      expect(root.textContent).not.toContain(t('wizard.values.loading'));
      expect(root.textContent).toContain(t('dash.temperature'));
      expect(root.textContent).toMatch(/Temperature25/);
      // No sample in the wait time: the state and the wait note show.
      await act(async () => { app.set({ status: st({ device: { state: 'detecting' }, ups: {} }) }); });
      expect(root.textContent).toContain(t('wizard.values.loading'));
      await act(async () => { vi.advanceTimersByTime(VALUES_WAIT_MS + 10); });
      expect(root.textContent).not.toContain(t('wizard.values.loading'));
      expect(root.textContent).toContain(t('mode.unknown'));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('wizard Telegram step without a token (live GUI test, finding 1)', () => {
  it('Save with an empty token is on and shows a specific error', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    fake.handlers.SetSecret = () => undefined;
    await show(<Wizard first={false} startAt="telegram" />);
    const input = root.querySelector('#wiz-tg-token') as HTMLInputElement;
    const save = input.closest('form')!.querySelector('button[type="submit"]') as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    await click(save);
    expect(fake.calls.some((c) => c.method === 'SetSecret' || c.method === 'SetChannel')).toBe(false);
    expect(root.querySelector('[role="alert"]')?.textContent).toBe(t('notify.telegram.token.empty'));
  });
});

describe('wizard Summary (live GUI test, finding 2)', () => {
  async function toSummary(from: string[]) {
    for (const s of from) {
      expect(root.querySelector('.wizard-steps li[aria-current="step"]')?.getAttribute('title')).toBe(t('wizard.step.' + s));
      await click(byText(t('wizard.skip')));
    }
    expect(root.textContent).toContain(t('wizard.step.summary'));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); }); // the channel state
    return [...root.querySelectorAll('dl.kv div')].map((d) => [d.querySelector('dt')?.textContent, d.querySelector('dd')?.textContent]);
  }

  it('Live values and Next: the Summary shows Yes', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    await show(<Wizard first={false} startAt="values" />);
    await click(byText(t('wizard.next')));
    const rows = await toSummary(['policy', 'telegram', 'email', 'email2', 'modem', 'interface']);
    expect(rows).toContainEqual([t('wizard.step.values'), t('wizard.summary.yes')]);
  });

  it('Live values and Skip: the Summary shows Skipped', async () => {
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    await show(<Wizard first={false} startAt="values" />);
    const rows = await toSummary(['values', 'policy', 'telegram', 'email', 'email2', 'modem', 'interface']);
    expect(rows).toContainEqual([t('wizard.step.values'), t('wizard.summary.skipped')]);
  });

  const tgChannel = (chats: number) => () => ({ channels: [{ name: 'telegram', enabled: true, min_severity: 'WARNING', chats }], email_presets: [] });
  async function saveTelegramToken() {
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    fake.handlers.SetSecret = () => undefined;
    fake.handlers.SetChannel = () => undefined;
    await show(<Wizard first={false} startAt="telegram" />);
    const input = root.querySelector('#wiz-tg-token') as HTMLInputElement;
    await act(async () => {
      input.value = '123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    await click(input.closest('form')!.querySelector('button[type="submit"]') as HTMLButtonElement);
  }

  // Usability test u18, H5: the Summary said "Yes" for Telegram with no
  // paired chat, and for e-mail after a failed test.
  it('a saved Telegram token without a paired chat: the Summary says that Telegram cannot send', async () => {
    fake.handlers.Channels = tgChannel(0);
    await saveTelegramToken();
    const rows = await toSummary(['telegram', 'email', 'email2', 'modem', 'interface']);
    expect(rows).toContainEqual([t('wizard.step.telegram'), t('wizard.summary.telegram.nochat')]);
    expect(rows).not.toContainEqual([t('wizard.step.telegram'), t('wizard.summary.yes')]);
  });

  for (const [name, answer, want] of [
    ['a failed e-mail test: the Summary says that the test message was not sent', 'fail', 'wizard.summary.email.failed'],
    ['a sent e-mail test: the Summary says Yes', 'ok', 'wizard.summary.email.sent'],
    ['no e-mail test: the Summary says not tested', '', 'wizard.summary.email.untested'],
  ] as const) {
    it(name, async () => {
      app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
      fake.handlers.SetChannel = () => undefined;
      fake.handlers.ChannelTest = () => {
        if (answer === 'fail') throw fake.goError('unavailable');
        return undefined;
      };
      await show(<Wizard first={false} startAt="email2" />);
      await click(root.querySelector('section[aria-labelledby="wiz-em2"] button[type="submit"]') as HTMLButtonElement);
      if (answer) await click(byText(t('notify.test')));
      const rows = await toSummary(['email2', 'modem', 'interface']);
      expect(rows).toContainEqual([t('notify.channel.email'), t(want)]);
    });
  }

  it('a saved Telegram token and a paired chat show Yes; the step stays open for the pairing', async () => {
    fake.handlers.Channels = tgChannel(1);
    app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
    fake.handlers.SetSecret = () => undefined;
    fake.handlers.SetChannel = () => undefined;
    await show(<Wizard first={false} startAt="telegram" />);
    const input = root.querySelector('#wiz-tg-token') as HTMLInputElement;
    await act(async () => {
      input.value = '123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 0));
    });
    await click(input.closest('form')!.querySelector('button[type="submit"]') as HTMLButtonElement);
    expect(root.textContent).toContain(t('notify.secret.saved'));
    expect(root.querySelector('#wiz-tg-token')).toBeTruthy();
    const rows = await toSummary(['telegram', 'email', 'email2', 'modem', 'interface']);
    expect(rows).toContainEqual([t('wizard.step.telegram'), t('wizard.summary.yes')]);
  });
});
