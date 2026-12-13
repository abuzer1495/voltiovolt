// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build !linux

package main

// trayHostPresent reports whether a tray host can show the tray icon.
// Windows and macOS always have a notification area or a menu bar.
func trayHostPresent() bool { return true }
