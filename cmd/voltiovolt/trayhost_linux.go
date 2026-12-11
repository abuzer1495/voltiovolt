// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package main

import "github.com/godbus/dbus/v5"

// statusNotifierWatcher is the D-Bus name of the tray host. The Linux tray
// of Wails (StatusNotifierItem) shows an icon only when a program owns this
// name, for example the panel of KDE, the AppIndicator extension of GNOME,
// or a status bar like waybar. Without it there is no tray icon.
const statusNotifierWatcher = "org.kde.StatusNotifierWatcher"

// trayHostPresent reports whether a tray host can show the tray icon.
// The check is at each close of the window: a panel can start or stop
// while VoltioVolt runs.
func trayHostPresent() bool {
	conn, err := dbus.SessionBus()
	if err != nil {
		return false
	}
	var owned bool
	if err := conn.BusObject().Call("org.freedesktop.DBus.NameHasOwner", 0, statusNotifierWatcher).Store(&owned); err != nil {
		return false
	}
	return owned
}
