// SPDX-License-Identifier: AGPL-3.0-or-later
// Device screen (VLT-IS-005 TASK 03-00-00-005 step 1; VLT-IS-006 TASK
// 03-00-00-004 step 3.4 and TASK 03-00-00-008): status, port list, port
// scan, "Use this port", Device settings.
import { useEffect, useState } from 'preact/hooks';
import { api, errorCode, type DeviceStatus, type Line, type ScanResult, type SerialPort } from '../api';
import { Confirm, errText, isWindows } from '../components';
import { HelpLine } from '../help';
import { BatteryReplace } from './battery';
import { DASH, num, time } from '../format';
import { t } from '../i18n';
import { app } from '../state';
import { useStore } from '../store';

export const SCAN_TEXT = 'SCAN PORTS';
const LINES: Line[] = ['unchanged', 'on', 'off'];

/** Units of the rating and model fields (internal/dialect Quantity types). */
const UNITS: Record<string, string> = {
  Voltage: 'V', BatteryVoltage: 'V', NominalInput: 'V', NominalOutput: 'V', Current: 'A', Frequency: 'Hz', PowerFactor: '%', RatedVA: 'VA',
};

type Quantity = { Value: number; Valid: boolean; Raw?: string };

function isQuantity(v: unknown): v is Quantity {
  return typeof v === 'object' && v !== null && 'Valid' in v && 'Value' in v;
}

/** kvRows formats a profile object (rating, information, model data,
 * firmware): a quantity is its number and unit, or DASH when it is not
 * valid; a field "XValid" or "XOK" hides X when it is false and is not
 * shown itself. Labels use the device.f.* texts. */
export function kvRows(obj: Record<string, unknown>): [string, string][] {
  const rows: [string, string][] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (/(Valid|OK)$/.test(k) && typeof v === 'boolean') continue;
    const flag = obj[k + 'Valid'] ?? obj[k + 'OK'];
    let text: string;
    if (flag === false || v === null || v === undefined || v === '') {
      text = DASH;
    } else if (isQuantity(v)) {
      text = v.Valid ? num(v.Value, 2) + (UNITS[k] ? ' ' + UNITS[k] : '') : DASH;
    } else if (typeof v === 'number') {
      text = num(v, 2) + (UNITS[k] ? ' ' + UNITS[k] : '');
    } else if (typeof v === 'object') {
      text = JSON.stringify(v);
    } else {
      text = String(v);
    }
    const key = 'device.f.' + k;
    const label = t(key);
    rows.push([label === key ? k : label, text]);
  }
  return rows;
}

function KV({ obj }: { obj?: Record<string, unknown> }) {
  if (!obj) return <p>{DASH}</p>;
  return (
    <dl class="kv">
      {kvRows(obj).map(([k, v]) => (
        <div>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

type Cfg = DeviceStatus['config'];

const DEFAULT_CFG: Cfg = { transport: 'not_configured', serial_port: '', serial_dtr: 'unchanged', serial_rts: 'unchanged', allowed_ports: [] };

function portsText(l: string[] | null | undefined): string {
  return (l ?? []).join(', ');
}

function parsePorts(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter((x) => x !== '');
}

export function DeviceSettings({ cfg, elevated, onSaved }: { cfg: Cfg; elevated: boolean; onSaved: () => void }) {
  const [v, setV] = useState<Cfg>(cfg);
  const [allowed, setAllowed] = useState(portsText(cfg.allowed_ports));
  const [ask, setAsk] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [realShutdown, setRealShutdown] = useState(false);
  useEffect(() => {
    setV(cfg);
    setAllowed(portsText(cfg.allowed_ports));
  }, [cfg.transport, cfg.serial_port, cfg.serial_dtr, cfg.serial_rts, portsText(cfg.allowed_ports)]);
  useEffect(() => {
    void api.settings().then((r) => {
      const s = (r?.settings ?? []).find((x) => x.key === 'test.real_shutdown');
      setRealShutdown(s?.value === true);
    }, () => undefined);
  }, []);
  async function save() {
    setAsk(false);
    try {
      await api.setDeviceSettings({
        'device.transport': v.transport,
        'device.serial_port': v.serial_port,
        'device.serial_dtr': v.serial_dtr,
        'device.serial_rts': v.serial_rts,
        'device.serial.allowed_ports': parsePorts(allowed),
      });
      if (v.transport === 'test' || cfg.transport === 'test') {
        await api.setSetting('test.real_shutdown', realShutdown);
      }
      setMsg({ kind: 'ok', text: t('device.saved') });
      onSaved();
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    }
  }
  const leavingDemo = cfg.transport === 'demo' && v.transport !== 'demo';
  const leavingTest = cfg.transport === 'test' && v.transport !== 'test';
  const line = (id: string, label: string, val: Line, set: (l: Line) => void) => (
    <>
      <label for={id}>{t(label)}</label>
      <select id={id} disabled={!elevated} value={val} onChange={(e) => set((e.target as HTMLSelectElement).value as Line)}>
        {LINES.map((l) => <option value={l}>{t('device.line.' + l)}</option>)}
      </select>
    </>
  );
  return (
    <section class="card" aria-labelledby="devset-title">
      <h3 id="devset-title">{t('device.settings')}</h3>
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      <form class="form" onSubmit={(e) => { e.preventDefault(); setAsk(true); }}>
        <label for="dev-transport">{t('device.transport')}</label>
        <select id="dev-transport" disabled={!elevated} value={v.transport} onChange={(e) => setV({ ...v, transport: (e.target as HTMLSelectElement).value })}>
          <option value="not_configured">{t('device.transport.not_configured')}</option>
          <option value="auto">{t('device.transport.auto')}</option>
          <option value="hid">{t('device.transport.hid')}</option>
          <option value="serial">{t('device.transport.serial')}</option>
          <option value="demo">{t('device.transport.demo')}</option>
          <option value="test">{t('device.transport.test')}</option>
        </select>
        <label for="dev-port">{t('device.serial_port')}</label>
        <input id="dev-port" disabled={!elevated} value={v.serial_port}
          placeholder={isWindows() ? t('help.serial.example') : t('help.serial.example.linux')}
          onInput={(e) => setV({ ...v, serial_port: (e.target as HTMLInputElement).value })} />
        <HelpLine text={t('help.serial')} more={t('help.serial.more')} />
        <label for="dev-allowed">{t('device.allowed_ports')}</label>
        <input id="dev-allowed" disabled={!elevated} value={allowed} onInput={(e) => setAllowed((e.target as HTMLInputElement).value)} />
        {line('dev-dtr', 'device.dtr', v.serial_dtr ?? 'unchanged', (l) => setV({ ...v, serial_dtr: l }))}
        <HelpLine text={t('help.dtr')} />
        {line('dev-rts', 'device.rts', v.serial_rts ?? 'unchanged', (l) => setV({ ...v, serial_rts: l }))}
        <HelpLine text={t('help.dtr')} />
        {(v.transport === 'test' || cfg.transport === 'test') ? (
          <>
            <label class="check" for="dev-real-shutdown">
              <input id="dev-real-shutdown" type="checkbox" disabled={!elevated} checked={realShutdown}
                onChange={(e) => setRealShutdown((e.target as HTMLInputElement).checked)} />
              {t('device.test.real_shutdown')}
            </label>
            <p class="msg msg-error" role="alert">{t('device.test.real_shutdown.warn')}</p>
          </>
        ) : null}
        <button type="submit" class="primary" disabled={!elevated}>{t('common.save')}</button>
      </form>
      {ask ? <Confirm
        text={leavingDemo ? t('device.demo.leave') : leavingTest ? t('device.test.leave') : t('device.confirm')}
        confirmLabel={leavingDemo ? t('device.demo.leave.button') : leavingTest ? t('device.test.leave.button') : t('device.confirm.button')}
        onConfirm={() => void save()} onCancel={() => setAsk(false)} /> : null}
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

function desc(p: SerialPort): string {
  if (!p.is_usb) return DASH;
  const id = p.vid || p.pid ? `${p.vid ?? '?'}:${p.pid ?? '?'}` : '';
  return [p.product, id].filter((x) => x).join(' ') || DASH;
}

function resultText(r: ScanResult | undefined): string {
  if (!r) return DASH;
  if (r.result === 'response' && r.valid_q1) return t('device.scan.result.response.q1');
  return t('device.scan.result.' + r.result);
}

/** Ports is the port list with the scan and "Use this port". */
/**
 * Ports is the port list. part "select" has the list with "Use" and
 * "Refresh"; part "scan" has the optional scan with its WARNING; "all" has
 * both (Device screen). VLT-IS-012 TASK 03-00-00-001 step 2.2.
 */
export function Ports({ elevated, onUsed, fromDemo = false, fromTest = false, part = 'all' }: { elevated: boolean; onUsed: () => void; fromDemo?: boolean; fromTest?: boolean; part?: 'all' | 'select' | 'scan' }) {
  const withUse = part !== 'scan';
  const withScan = part !== 'select';
  const [ports, setPorts] = useState<SerialPort[] | null>(null);
  const [marked, setMarked] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, ScanResult>>({});
  const [text, setText] = useState('');
  const [use, setUse] = useState<string | null>(null);
  // VLT-IS-012 TASK 03-00-00-003 step 3: the UPS profile for the port to
  // use ("" = Other UPS: automatic detection).
  const [profile, setProfile] = useState('');
  const usePort = ports?.find((p) => p.name === use);
  const offered = usePort?.profiles ?? [];
  function ask(p: SerialPort) {
    setProfile(p.profiles?.[0]?.id ?? '');
    setUse(p.name);
  }
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const load = () => api.devicePorts().then((r) => setPorts(r?.ports ?? []), (e) => setMsg({ kind: 'error', text: errText(errorCode(e)) }));
  useEffect(() => {
    void load();
  }, []);
  const list = Object.keys(marked).filter((k) => marked[k]);
  async function scan(e: Event) {
    e.preventDefault();
    setMsg(null);
    if (list.length === 0) return setMsg({ kind: 'error', text: t('device.scan.none') });
    if (text !== SCAN_TEXT) return setMsg({ kind: 'error', text: t('device.scan.mismatch') });
    try {
      const r = await api.deviceScan(list, text);
      const m: Record<string, ScanResult> = {};
      for (const x of r?.results ?? []) m[x.name] = x;
      setResults(m);
      setText('');
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
    }
  }
  async function useNow(name: string) {
    setUse(null);
    try {
      const chosen = offered.some((x) => x.id === profile) ? profile : '';
      const settings: Record<string, unknown> = { 'device.transport': 'serial', 'device.serial_port': name, 'device.profile': chosen };
      // The profile has DTR and RTS unchanged.
      if (chosen) Object.assign(settings, { 'device.serial_dtr': 'unchanged', 'device.serial_rts': 'unchanged' });
      await api.setDeviceSettings(settings);
      setMsg({ kind: 'ok', text: t('device.saved') });
      onUsed();
    } catch (x) {
      setMsg({ kind: 'error', text: errText(errorCode(x)) });
    }
  }
  return (
    <section class="card" aria-labelledby="ports-title">
      <h3 id="ports-title">{t('device.ports')}</h3>
      <HelpLine text={t('help.serial')} more={t('device.busy.help') + ' ' + t('help.serial.more')} />
      {!elevated ? <p class="note">{t('locked.need')}</p> : null}
      {ports && ports.length === 0 ? <p>{t('device.ports.none')}</p> : null}
      {ports && ports.length > 0 ? (
        <table class="table">
          <caption>{t('device.ports')}</caption>
          <thead>
            <tr>
              {withScan ? <th scope="col">{t('device.ports.mark')}</th> : null}
              <th scope="col">{t('device.ports.name')}</th>
              <th scope="col">{t('device.ports.desc')}</th>
              {withScan ? <th scope="col">{t('device.ports.result')}</th> : null}
              {withUse ? <th scope="col"><span aria-hidden="true">{t('device.ports.use.short')}</span><span class="sr-only">{t('device.ports.use')}</span></th> : null}
            </tr>
          </thead>
          <tbody>
            {ports.map((p) => (
              <tr>
                {withScan ? (
                  <td>
                    <input type="checkbox" aria-label={t('device.ports.mark.label', { name: p.name })} disabled={!elevated} checked={!!marked[p.name]}
                      onChange={(e) => setMarked({ ...marked, [p.name]: (e.target as HTMLInputElement).checked })} />
                  </td>
                ) : null}
                <td><code>{p.name}</code></td>
                <td>
                  {desc(p)}
                  {p.probable_ups ? <> <span class="badge badge-ok" title={p.bridge}>{t('device.ports.probable')}</span></> : null}
                </td>
                {withScan ? <td>{resultText(results[p.name])}</td> : null}
                {withUse ? (
                  <td>
                    <button type="button" aria-label={t('device.ports.use.label', { name: p.name })} disabled={!elevated} onClick={() => ask(p)}>{t('device.ports.use.short')}</button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      <button type="button" onClick={() => void load()}>{t('common.refresh')}</button>
      {withScan ? (
        <>
          <div class="banner banner-warn" role="note">
            <span aria-hidden="true" class="banner-icon">⚠</span>
            <span>{t('device.scan.warning')}</span>
          </div>
          {part === 'scan' ? null : <HelpLine text={t('device.scan.explain')} more={t('device.scan.why')} />}
          <form class="form" onSubmit={(e) => void scan(e)}>
            <label for="scan-text">{t('device.scan.label', { text: SCAN_TEXT })}</label>
            <input id="scan-text" disabled={!elevated} value={text} autoComplete="off" onInput={(e) => setText((e.target as HTMLInputElement).value)} />
            <button type="submit" class="danger" disabled={!elevated || text !== SCAN_TEXT || list.length === 0}>{t('device.scan.button')}</button>
          </form>
        </>
      ) : null}
      {use && offered.length > 0 ? (
        <fieldset class="profile-choice">
          <legend>{t('device.profile.legend')}</legend>
          {offered.map((x) => (
            <label><input type="radio" name="ups-profile" value={x.id} checked={profile === x.id} onChange={() => setProfile(x.id)} /> {x.name}</label>
          ))}
          <label><input type="radio" name="ups-profile" value="" checked={profile === ''} onChange={() => setProfile('')} /> {t('device.profile.other')}</label>
        </fieldset>
      ) : null}
      {use ? (
        <Confirm text={fromDemo ? t('device.demo.leave') : fromTest ? t('device.test.leave') : t('device.ports.use.confirm', { name: use })}
          confirmLabel={fromDemo ? t('device.demo.leave.button') : fromTest ? t('device.test.leave.button') : t('device.ports.use.button')}
          onConfirm={() => void useNow(use)} onCancel={() => setUse(null)} />
      ) : null}
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

export function Device() {
  const s = useStore(app);
  const [d, setD] = useState<DeviceStatus | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => api.deviceStatus().then(setD, (e) => setErr(errText(errorCode(e))));
  useEffect(() => {
    void load();
  }, []);
  const p = d?.profile;
  const elevated = !!s.auth?.elevated;
  return (
    <div class="screen">
      <h2>{t('nav.device')}</h2>
      {err ? <p role="alert" class="msg msg-error">{err}</p> : null}
      <section class="card" aria-labelledby="dev-title">
        <h3 id="dev-title">{t('device.status')}</h3>
        <dl class="kv selectable-values">
          <div><dt>{t('device.state')}</dt><dd>{d?.state ? t('device.state.' + d.state) : DASH}</dd></div>
          <div><dt>{t('device.since')}</dt><dd>{time(d?.since)}</dd></div>
          <div><dt>{t('device.transport')}</dt><dd>{p?.transport ?? DASH}</dd></div>
          <div><dt>{t('device.port')}</dt><dd>{p?.port || DASH}</dd></div>
          <div><dt>{t('device.dialect')}</dt><dd>{p?.dialect ?? DASH}</dd></div>
          <div><dt>{t('device.supported')}</dt><dd>{p?.supported?.join(', ') || DASH}</dd></div>
          <div><dt>{t('device.serial')}</dt><dd>{p?.serial_number || DASH}</dd></div>
        </dl>
        {d?.state === 'port busy' ? <p role="alert" class="msg msg-error">{t('device.busy.help')}</p> : null}
        {(d?.state === 'port permission denied' || d?.state === 'permission denied') ? <p role="alert" class="msg msg-error">{t('device.port.permission.help')}</p> : null}
        {(d?.state === 'hid permission denied' || d?.state === 'permission denied') ? <p role="alert" class="msg msg-error">{t('device.hid.permission.help')}</p> : null}
        {d?.state === 'not configured' ? <p class="note">{t('device.notconfigured.help')}</p> : null}
        {d?.state === 'simulator not found' ? <p class="note">{t('device.test.notfound')}</p> : null}
        <button type="button" onClick={() => void load()}>{t('common.refresh')}</button>
      </section>
      <Ports elevated={elevated} onUsed={() => void load()} fromDemo={d?.config?.transport === 'demo'} fromTest={d?.config?.transport === 'test'} />
      <section class="card"><h3>{t('device.nominal')}</h3><KV obj={p?.nominal} /></section>
      <BatteryReplace elevated={elevated} status={s.status} />
      <BatteryEstimate elevated={elevated} />
      <section class="card"><h3>{t('device.model')}</h3><KV obj={p?.info} /><KV obj={p?.model_data} /><KV obj={p?.firmware} /></section>
      {d ? <DeviceSettings cfg={{ ...DEFAULT_CFG, ...(d.config ?? {}) }} elevated={elevated} onSaved={() => void load()} /> : null}
      {d?.config?.transport === 'demo' ? <DemoPowerFail elevated={elevated} /> : null}
    </div>
  );
}

const BATTERY_FIELDS: { key: string; help: string; def: string }[] = [
  { key: 'battery.cell_empty_v', help: 'help.battery.cell_empty', def: '1.667' },
  { key: 'battery.cell_full_v', help: 'help.battery.cell_full', def: '2.267' },
  { key: 'battery.block_empty_v', help: 'help.battery.block_empty', def: '10.0' },
  { key: 'battery.block_full_v', help: 'help.battery.block_full', def: '13.6' },
];

function BatteryEstimate({ elevated }: { elevated: boolean }) {
  const [vals, setVals] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  useEffect(() => {
    void api.settings().then((r) => {
      const next: Record<string, string> = {};
      const list = r?.settings ?? [];
      for (const f of BATTERY_FIELDS) {
        const s = list.find((x) => x.key === f.key);
        next[f.key] = s && s.value !== undefined && s.value !== null ? String(s.value) : f.def;
      }
      setVals(next);
    }, () => undefined);
  }, []);
  async function save(e: Event) {
    e.preventDefault();
    setMsg(null);
    try {
      for (const f of BATTERY_FIELDS) {
        const n = Number(vals[f.key]);
        if (!Number.isFinite(n)) throw new Error('invalid');
        await api.setSetting(f.key, n);
      }
      setMsg({ kind: 'ok', text: t('device.saved') });
    } catch (err) {
      setMsg({ kind: 'error', text: errText(errorCode(err)) });
    }
  }
  return (
    <section class="card" aria-labelledby="batt-est-title">
      <h3 id="batt-est-title">{t('help.battery.title')}</h3>
      <HelpLine text={t('help.battery')} />
      <form class="form form-2col" onSubmit={save}>
        {BATTERY_FIELDS.map((f) => (
          <>
            <label for={'be-' + f.key}>{t(f.help)}</label>
            <input id={'be-' + f.key} inputMode="decimal" disabled={!elevated} value={vals[f.key] ?? ''}
              placeholder={f.def} onInput={(e) => setVals({ ...vals, [f.key]: (e.target as HTMLInputElement).value })} />
          </>
        ))}
        <button type="submit" class="primary" disabled={!elevated}>{t('common.save')}</button>
      </form>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}

function DemoPowerFail({ elevated }: { elevated: boolean }) {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      await api.demoPowerFail();
      setMsg({ kind: 'ok', text: t('device.demo.powerfail') });
    } catch (e) {
      setMsg({ kind: 'error', text: errText(errorCode(e)) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section class="card" aria-labelledby="demo-pf-title">
      <h3 id="demo-pf-title">{t('device.transport.demo')}</h3>
      <button type="button" class="primary" disabled={!elevated || busy} onClick={() => void run()}>{t('device.demo.powerfail')}</button>
      {msg ? <p role={msg.kind === 'error' ? 'alert' : 'status'} class={'msg msg-' + msg.kind}>{msg.text}</p> : null}
    </section>
  );
}
