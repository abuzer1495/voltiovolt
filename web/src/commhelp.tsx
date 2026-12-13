// SPDX-License-Identifier: AGPL-3.0-or-later
// CommLostHelp tells what to examine when VLT gets no data from the UPS
// (usability test u13, finding 22: "Communication lost" gave no help).
import type { StatusPush } from './api';
import { t } from './i18n';

/** commPort is the serial port of the UPS link, or ''. */
export function commPort(s: StatusPush | null): string {
  const dev = s?.device;
  return dev?.profile?.port || dev?.config?.serial_port || '';
}

export function CommLostHelp({ s, simple = false }: { s: StatusPush | null; simple?: boolean }) {
  const transport = s?.device?.config?.transport;
  if (transport === 'demo' || transport === 'test') {
    return <p class="small comm-help" role="note">{t('comm.help.sim')}</p>;
  }
  const port = commPort(s);
  return (
    <div class="small comm-help" role="note">
      <p>{t('comm.help.title')}</p>
      <ol>
        <li>{t('comm.help.power')}</li>
        <li>{t('comm.help.cable')}</li>
        <li>{port ? t('comm.help.port', { port }) : t('comm.help.port.none')} {simple ? t('comm.help.port.simple') : t('comm.help.port.expert')}</li>
        <li>{t('comm.help.other')}</li>
      </ol>
      <p>{t('comm.help.wait')}</p>
    </div>
  );
}
