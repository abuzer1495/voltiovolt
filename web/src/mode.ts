// SPDX-License-Identifier: AGPL-3.0-or-later
// Simple and Expert mode (VLT-IS-011 TASK 03-00-00-003, OD-53). The mode is
// the "ui." Setting ui.mode; the default is Simple. A "ui." Setting needs
// no elevated state. Without a store (for example no PIN in service mode)
// the choice is kept in localStorage.
import { api } from './api';
import { createStore } from './store';

export type UIMode = 'simple' | 'expert';
export const UI_MODE_KEY = 'ui.mode';
const LOCAL_KEY = 'vlt.ui-mode';

export const ui = createStore<{ mode: UIMode; loaded: boolean }>({ mode: 'simple', loaded: false });

function parse(v: unknown): UIMode | null {
  return v === 'simple' || v === 'expert' ? v : null;
}

function local(): UIMode | null {
  try {
    return parse(typeof localStorage !== 'undefined' ? localStorage.getItem(LOCAL_KEY) : null);
  } catch {
    return null;
  }
}

/** loadMode reads ui.mode from the Settings of vltd. */
export async function loadMode(): Promise<UIMode> {
  let m: UIMode | null = null;
  let stored = false;
  try {
    const r = await api.settings();
    const s = (r?.settings ?? []).find((x) => x.key === UI_MODE_KEY);
    if (s && !s.default) stored = true;
    m = parse(s?.value);
  } catch {
    /* no Settings: use the local choice */
  }
  if (!stored) m = local() ?? m;
  const mode = m ?? 'simple';
  ui.set({ mode, loaded: true });
  return mode;
}

let lockedCheck: () => boolean = () => false;

/**
 * setModeLock sets the check "the GUI is locked" (state.ts: a PIN is set
 * and the session is not elevated). While locked, the mode does not
 * change (usability test u13, finding 13).
 */
export function setModeLock(f: () => boolean): void {
  lockedCheck = f;
}

/** modeLocked tells whether the lock protects the mode now. */
export function modeLocked(): boolean {
  return lockedCheck();
}

/**
 * firstStartMode is for the wizard at the first start. When ui.mode is
 * not stored in the Settings (a new data folder), the mode is Simple, the
 * default of OD-53. A choice in localStorage from an earlier VoltioVolt
 * (the WebView keeps it for all data folders) is removed. Usability test
 * u13, finding 31: the wizard of a first start preselected Expert. When
 * ui.mode is stored, or the Settings cannot be read, nothing changes.
 */
export async function firstStartMode(): Promise<UIMode> {
  try {
    const r = await api.settings();
    const s = (r?.settings ?? []).find((x) => x.key === UI_MODE_KEY);
    if (!s || !s.default) return ui.get().mode;
  } catch {
    return ui.get().mode;
  }
  try {
    localStorage.removeItem(LOCAL_KEY);
  } catch {
    /* no local store */
  }
  ui.set({ mode: 'simple', loaded: true });
  return 'simple';
}

/**
 * setMode changes the mode at once and stores it. While the GUI is locked
 * it does nothing and gives false (force: the demo navigation of the
 * screenshots).
 */
export async function setMode(mode: UIMode, force = false): Promise<boolean> {
  if (!force && lockedCheck()) return false;
  ui.set({ mode, loaded: true });
  try {
    localStorage.setItem(LOCAL_KEY, mode);
  } catch {
    /* no local store */
  }
  try {
    await api.setSetting(UI_MODE_KEY, mode);
  } catch {
    /* kept in localStorage */
  }
  return true;
}
