// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build windows

package main

import "golang.org/x/sys/windows"

// instanceRunning tells if a VoltioVolt with this single instance name
// runs: Wails (pkg/application/single_instance_windows.go) holds the
// mutex wails-app-<id>-sim while it runs.
func instanceRunning(id string) bool {
	name, err := windows.UTF16PtrFromString("wails-app-" + id + "-sim")
	if err != nil {
		return false
	}
	h, err := windows.OpenMutex(windows.SYNCHRONIZE, false, name)
	if err != nil {
		return false
	}
	_ = windows.CloseHandle(h)
	return true
}
