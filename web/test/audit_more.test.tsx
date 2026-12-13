// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 23: "Load more entries" stayed after the
// last entry. audit.list gives next = the last seq, also on the last page.
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLang, t } from '../src/i18n';
import { AuditLog } from '../src/screens/security';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

let root: HTMLElement;
const rows = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({ seq: from + i, ts: '2026-11-10T10:00:00Z', actor: 'gui', action: 'pin_entry', target: '', result: 'ok' }));
// The server of internal/ipc/server.go: next = last seq, or after.
function server(total: number) {
  fake.handlers.Audit = (...a: unknown[]) => {
    const after = a[0] as number;
    const limit = a[1] as number;
    const r = rows(after + 1, Math.max(0, Math.min(limit, total - after)));
    return { rows: r, next: r.length ? r[r.length - 1].seq : after };
  };
}
async function flush() {
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
}
const more = () => [...root.querySelectorAll('button')].find((b) => b.textContent === t('audit.more'));
beforeEach(() => {
  fake.reset();
  setLang('en');
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

describe('Audit log end', () => {
  it('fewer entries than one page: no button, the end text', async () => {
    server(7);
    await act(async () => render(<AuditLog />, root));
    await flush();
    expect(more()).toBeUndefined();
    expect(root.textContent).toContain(t('audit.end.n', { n: 7 }));
  });
  it('more pages: the button goes away after the last page', async () => {
    server(120);
    await act(async () => render(<AuditLog />, root));
    await flush();
    expect(root.querySelectorAll('tbody tr').length).toBe(50);
    await act(async () => { more()!.click(); });
    await flush();
    expect(more()).toBeDefined();
    await act(async () => { more()!.click(); });
    await flush();
    expect(root.querySelectorAll('tbody tr').length).toBe(120);
    expect(more()).toBeUndefined();
    expect(root.textContent).toContain(t('audit.end.n', { n: 120 }));
  });
  it('exactly one page: one more click shows the end', async () => {
    server(50);
    await act(async () => render(<AuditLog />, root));
    await flush();
    await act(async () => { more()!.click(); });
    await flush();
    expect(more()).toBeUndefined();
    expect(root.querySelectorAll('tbody tr').length).toBe(50);
  });
  it('Turkish text', () => {
    setLang('tr');
    expect(t('audit.end.n', { n: 3 })).toBe('Başka kayıt yok: 3 kaydın tümü gösteriliyor.');
  });
});
