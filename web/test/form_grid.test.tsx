// SPDX-License-Identifier: AGPL-3.0-or-later
// Usability test u13, finding 15: in the e-mail form of the Notifications
// screen each label sat one row off its field. A help line (div.field-help)
// took one cell of the two-column grid, so the next labels moved to the
// second column. This test places the children of each .form like the CSS
// grid does (auto placement, two columns, full-width items from styles.css)
// and checks that each label is in column 1 next to its field.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render } from 'preact';
import { act } from 'preact/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChannelsList } from '../src/api';
import { setLang } from '../src/i18n';
import { Notifications } from '../src/screens/notifications';
import { app } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

const css = readFileSync(join(__dirname, '../src/styles.css'), 'utf8');
// The selectors of the full-width rule ("grid-column: 1 / -1") for .form.
function fullWidth(): string[] {
  const m = css.match(/\.form > button,[^{]*\{\s*grid-column: 1 \/ -1;/);
  if (!m) throw new Error('no full-width rule');
  return m[0].split('{')[0].split(',').map((x) => x.trim()).filter((x) => x.startsWith('.form > ')).map((x) => x.slice(8));
}

const LIST: ChannelsList = {
  channels: [{
    name: 'email', enabled: false, min_severity: 'WARNING', secret: { id: 'smtp.password', set: false },
    settings: { server: '', port: 465, security: 'tls', user: '', from: '', to: [] }, chats: 0,
  }],
  email_presets: [{ name: 'gmail', server: 'smtp.gmail.com', port: 465, security: 'tls' }],
};

let root: HTMLElement;
beforeEach(() => {
  fake.reset();
  setLang('en');
  fake.handlers.Channels = () => structuredClone(LIST);
  app.set({ auth: { pin_set: true, elevated: true } as never, conn: { state: 'connected', since: '' } });
  root = document.createElement('div');
  document.body.appendChild(root);
});
afterEach(() => {
  render(null, root);
  root.remove();
});

/** place gives the grid column (1 or 2) of each child, or 0 for a full row. */
function place(form: Element): { el: Element; col: number }[] {
  const full = fullWidth();
  const out: { el: Element; col: number }[] = [];
  let col = 1;
  for (const el of [...form.children]) {
    if (full.some((s) => el.matches(s))) {
      out.push({ el, col: 0 });
      col = 1;
      continue;
    }
    out.push({ el, col });
    col = col === 1 ? 2 : 1;
  }
  return out;
}

describe('two-column forms: label and field on one row', () => {
  it('the e-mail form', async () => {
    await act(async () => render(<Notifications />, root));
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const forms = [...root.querySelectorAll('form.form')];
    expect(forms.length).toBeGreaterThan(0);
    let labels = 0;
    for (const f of forms) {
      const cells = place(f);
      cells.forEach((c, i) => {
        if (c.el.tagName !== 'LABEL' || c.el.classList.contains('check')) return;
        labels++;
        const id = c.el.getAttribute('for');
        expect(c.col, 'label ' + id).toBe(1);
        expect(cells[i + 1]?.el.id, 'field after label ' + id).toBe(id);
        expect(cells[i + 1]?.col).toBe(2);
      });
    }
    expect(labels).toBeGreaterThanOrEqual(6); // server, port, security, user, from, to, ...
  });
});
