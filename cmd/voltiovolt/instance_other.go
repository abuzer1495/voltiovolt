// SPDX-License-Identifier: AGPL-3.0-or-later

//go:build !linux && !windows

package main

// instanceRunning is false on other systems: Wails decides.
func instanceRunning(string) bool { return false }
