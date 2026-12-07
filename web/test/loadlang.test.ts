// SPDX-License-Identifier: AGPL-3.0-or-later
// A stored ui.language is used also without a PIN (as ui.mode is). A test
// build with --lang tr stores it; the interface stayed English because
// the language was read only with a PIN.
import { describe, expect, it, vi } from 'vitest';
import { lang, setLang } from '../src/i18n';
import { start } from '../src/state';
import * as fake from './fakebridge';

vi.mock('../src/bridge', () => import('./fakebridge'));

describe('language at start', () => {
  it('is read from ui.language without a PIN', async () => {
    fake.reset();
    setLang('en');
    fake.handlers.Connection = () => ({ state: 'connected', since: '' });
    fake.handlers.Last = () => ({});
    fake.handlers.AuthStatus = () => ({ pin_set: false, elevated: false });
    fake.handlers.Settings = () => ({ settings: [{ key: 'ui.language', value: 'tr', default: false }] });
    start();
    await vi.waitFor(() => expect(lang()).toBe('tr'));
    setLang('en');
  });
});
