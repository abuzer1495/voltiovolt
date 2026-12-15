// SPDX-License-Identifier: AGPL-3.0-or-later
// A panel that opens under the button can be below the visible part of
// the screen. Usability test u18, K15: "Settings" (Simple mode) and "Edit"
// (Shutdown Policy) opened a panel at the end of the page, the screen did
// not move, and the click looked as if it did nothing.

/** reveal scrolls a newly opened panel into view. */
export function reveal(el: Element | null | undefined): void {
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
}
