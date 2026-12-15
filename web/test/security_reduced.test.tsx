// SPDX-License-Identifier: AGPL-3.0-or-later
// The "reduced protection" notice (SEC-005) tells the fact in plain words
// and what the user can do; the technical text is in the details
// (first-time user usability test u18, K10).
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SystemStatus } from '../src/api';
import { setLang, t } from '../src/i18n';
import { VaultView } from '../src/screens/security';

vi.mock('../src/bridge', () => import('./fakebridge'));

function sys(state: string, reason: string, key_mode: string): SystemStatus {
  return { vault: { state, reason, key_mode } } as unknown as SystemStatus;
}

let root: HTMLElement;
beforeEach(() => {
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
  setLang('en');
});

async function show(el: preact.JSX.Element) {
  await act(async () => render(el, root));
}

describe('reduced protection notice (K10)', () => {
  it('file key mode: plain notice and what to do; the codes are only in the details', async () => {
    await show(<VaultView st={sys('reduced protection', 'key mode file: Secret Service is not available', 'file')} />);
    const banner = root.querySelector('.banner')!;
    expect(banner.textContent).toContain(t('vault.reduced.plain'));
    expect(banner.textContent).toContain(t('vault.reduced.todo'));
    expect(banner.textContent).not.toMatch(/SEC-|TPM2|root erişimi olan bir kişi Gizli/);
    const det = root.querySelector('details.vault-details')!;
    expect(det.querySelector('summary')?.textContent).toBe(t('vault.reduced.details'));
    expect(det.textContent).toContain(t('vault.reduced.file'));
    expect(det.textContent).toContain(t('vault.keymode', { mode: t('vault.keymode.file') }));
    // The file case does not tell "no TPM2".
    expect(det.textContent).not.toContain(t('vault.reduced'));
    expect(root.textContent).toContain(t('vault.state.reduced protection'));
  });

  it('host key mode without TPM2: the TPM2 text is in the details', async () => {
    await show(<VaultView st={sys('reduced protection', 'key mode host: no TPM2 (SEC-005)', 'host')} />);
    expect(root.querySelector('details.vault-details')?.textContent).toContain(t('vault.reduced'));
    expect(root.querySelector('.banner')?.textContent).not.toContain('TPM2');
  });

  it('an available Vault shows the reason and key mode without details', async () => {
    await show(<VaultView st={sys('available', '', 'secret-service')} />);
    expect(root.querySelector('details')).toBeNull();
    expect(root.textContent).toContain(t('vault.keymode', { mode: t('vault.keymode.secret_service') }));
  });

  it('Turkish text says what the user can do', () => {
    setLang('tr');
    expect(t('vault.reduced.todo')).toContain('Yapabilecekleriniz');
    expect(t('vault.reduced.plain')).not.toContain('SEC-');
  });
});
