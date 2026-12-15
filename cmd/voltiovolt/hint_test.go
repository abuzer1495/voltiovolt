// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/abuzer1495/voltiovolt/internal/gui"
)

// TestMinimiseHintText: without a tray icon the first close minimises the
// window and tells that the monitoring continues (usability test u18,
// K16). The text of the current language is used.
func TestMinimiseHintText(t *testing.T) {
	en := dialogTexts(gui.TrayTexts{})
	if en.StillMonitoringMinimised != gui.DefaultTrayTexts.StillMonitoringMinimised || !strings.Contains(en.StillMonitoringMinimised, "taskbar") {
		t.Fatalf("en %q", en.StillMonitoringMinimised)
	}
	tr := dialogTexts(gui.TrayTexts{StillMonitoringMinimised: "VoltioVolt, UPS izlemeye devam eder. Pencere küçültüldü: görev çubuğundan yeniden açın."})
	if !strings.HasPrefix(tr.StillMonitoringMinimised, "VoltioVolt, UPS izlemeye devam eder.") {
		t.Fatalf("tr %q", tr.StillMonitoringMinimised)
	}
	if minimiseHintMarker == ".tray-hint-shown" {
		t.Fatal("the two hints must have their own marker")
	}
}

// TestHintNeededOnce: a hint shows one time for a data folder.
func TestHintNeededOnce(t *testing.T) {
	marker := filepath.Join(t.TempDir(), minimiseHintMarker)
	if !hintNeeded(marker) {
		t.Fatal("first time: no hint")
	}
	if hintNeeded(marker) {
		t.Fatal("second time: hint again")
	}
	st, err := os.Stat(marker)
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && st.Mode().Perm() != 0o600 {
		t.Fatalf("mode %v", st.Mode().Perm())
	}
}
