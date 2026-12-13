// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build linux

package main

import (
	"testing"

	"github.com/godbus/dbus/v5"
)

// TestInstanceRunningLinux owns the name like Wails does. Without a
// session bus (CI) it is skipped.
func TestInstanceRunningLinux(t *testing.T) {
	conn, err := dbus.SessionBusPrivate()
	if err != nil {
		t.Skip("no session bus:", err)
	}
	defer conn.Close()
	if conn.Auth(nil) != nil || conn.Hello() != nil {
		t.Skip("no session bus")
	}
	id := "com.voltiovolt.test.instance"
	if instanceRunning(id) {
		t.Fatal("running before the name is owned")
	}
	if r, err := conn.RequestName(id+".SingleInstance", dbus.NameFlagDoNotQueue); err != nil || r != dbus.RequestNameReplyPrimaryOwner {
		t.Skip("cannot own the name:", err)
	}
	if !instanceRunning(id) {
		t.Fatal("not running while the name is owned")
	}
}
