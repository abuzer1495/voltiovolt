// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"strings"
	"testing"
)

// Usability test u13, finding 24: a test build with --demo stopped
// without a message while the production VoltioVolt ran. Both used the
// single instance name com.voltiovolt.app; Wails gave the start to the
// running one and exited with code 0.
func TestInstanceIDOfBuild(t *testing.T) {
	if demoToolsEnabled && instanceID == "com.voltiovolt.app" {
		t.Fatal("a test build has the production single instance name")
	}
	if !demoToolsEnabled && instanceID != "com.voltiovolt.app" {
		t.Fatalf("production single instance name = %q", instanceID)
	}
	o := singleInstance()
	if o.UniqueID != instanceID || o.ExitCode != secondInstanceExit || o.ExitCode == 0 {
		t.Fatalf("single instance options = %+v", o)
	}
}

func TestAlreadyRunningText(t *testing.T) {
	s := alreadyRunningText("com.voltiovolt.app")
	for _, want := range []string{"runs already", "com.voltiovolt.app", "exit code 3", "tray"} {
		if !strings.Contains(s, want) {
			t.Errorf("text %q has no %q", s, want)
		}
	}
}

func TestInstanceRunningUnknownName(t *testing.T) {
	if instanceRunning("com.voltiovolt.test.nobody") {
		t.Fatal("a name that nobody owns is reported as running")
	}
}
