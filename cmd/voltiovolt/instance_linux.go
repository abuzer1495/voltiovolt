// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package main

import "github.com/godbus/dbus/v5"

// instanceRunning tells if a VoltioVolt with this single instance name
// runs: Wails (pkg/application/single_instance_linux.go) owns the D-Bus
// name <id>.SingleInstance on the session bus while it runs. Without a
// session bus it returns false; Wails then decides.
func instanceRunning(id string) bool {
	conn, err := dbus.SessionBusPrivate()
	if err != nil {
		return false
	}
	defer conn.Close()
	if err := conn.Auth(nil); err != nil {
		return false
	}
	if err := conn.Hello(); err != nil {
		return false
	}
	var has bool
	if err := conn.BusObject().Call("org.freedesktop.DBus.NameHasOwner", 0, id+".SingleInstance").Store(&has); err != nil {
		return false
	}
	return has
}
