// SPDX-License-Identifier: AGPL-3.0-or-later

package shotnav

import (
	"bytes"
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/abuzer1495/voltiovolt/internal/gui"
	"github.com/abuzer1495/voltiovolt/internal/store"
)

func TestHashAndNavJS(t *testing.T) {
	if Hash("") != "dashboard" || Hash("#wizard/pin") != "wizard/pin" {
		t.Fatalf("hash %q %q", Hash(""), Hash("#wizard/pin"))
	}
	js := NavJS("help")
	if !strings.Contains(js, "window.__VLT_DEMO_NAV__=true") || !strings.Contains(js, "__VLT_DEMO_HELP__=true") || !strings.Contains(js, "#help") {
		t.Fatalf("js %s", js)
	}
	js = NavJS("device")
	if strings.Contains(js, "__VLT_DEMO_HELP__=true") || !strings.Contains(js, "#device") {
		t.Fatalf("js %s", js)
	}
}

// The window runtime is ready after the front end has mounted. A hash
// change alone does not open the wizard, so the script must call the
// front end hook after it has set the flag and the hash.
func TestNavJSAppliesAfterMount(t *testing.T) {
	js := NavJS("wizard/interface")
	flag := strings.Index(js, "window.__VLT_DEMO_NAV__=true")
	hash := strings.Index(js, `window.location.hash="#wizard/interface"`)
	call := strings.Index(js, "window.applyVltDemoNav()")
	if flag < 0 || hash < 0 || call < 0 || call < flag || call < hash {
		t.Fatalf("js %s", js)
	}
	if !strings.Contains(js, `typeof window.applyVltDemoNav==="function"`) {
		t.Fatalf("call is not guarded: %s", js)
	}
}

func TestPrepareDirAndApplySettings(t *testing.T) {
	dir := t.TempDir()
	if err := PrepareDir(dir); err != nil {
		t.Fatal(err)
	}
	ok, err := (gui.FileFirstRun{Dir: dir}).Completed()
	if err != nil || !ok {
		t.Fatalf("wizard completed: %v %v", ok, err)
	}
	ctx := context.Background()
	st, err := store.Open(ctx, filepath.Join(dir, store.DBFileName), store.Options{})
	if err != nil {
		t.Fatal(err)
	}
	defer st.Close()
	st.SetMACKey(bytes.Repeat([]byte{9}, 32))
	if err := ApplySettings(ctx, st, Options{Demo: true, Lang: "tr", Mode: "expert"}); err != nil {
		t.Fatal(err)
	}
	check := func(key, want string) {
		t.Helper()
		s, err := st.GetSetting(ctx, key)
		if err != nil {
			t.Fatal(err)
		}
		var v string
		if err := json.Unmarshal(s.Value, &v); err != nil || v != want {
			t.Fatalf("%s = %s, want %s (%v)", key, s.Value, want, err)
		}
	}
	check(store.SettingDeviceTransport, "demo")
	check(store.SettingLanguage, "tr")
	check(store.SettingUIMode, "expert")
	ready := filepath.Join(dir, "ready")
	ReadyTouch(ready)
	if _, err := os.Stat(ready); err != nil {
		t.Fatal(err)
	}
}

func TestValidScreen(t *testing.T) {
	for _, s := range []string{"", "dashboard", "#device", "history", "simple", "expert", "help", "wizard", "wizard/pin", "wizard/summary"} {
		if !ValidScreen(s) {
			t.Errorf("%q is not valid", s)
		}
	}
	for _, s := range []string{"nosuch", "wizard/nosuch", "Device", "device/x", "wizard/"} {
		if ValidScreen(s) {
			t.Errorf("%q is valid", s)
		}
	}
}

// TestScreenListsMatchFrontEnd keeps Routes, WizardSteps and the CI
// screen list in step with the front end.
func TestScreenListsMatchFrontEnd(t *testing.T) {
	read := func(p string) string {
		b, err := os.ReadFile(filepath.Join("..", "..", p))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	app := read("web/src/app.tsx")
	for _, r := range Routes {
		if !strings.Contains(app, "{ id: '"+r+"'") {
			t.Errorf("route %q is not in app.tsx", r)
		}
	}
	if n := strings.Count(app, "label: 'nav."); n != len(Routes) {
		t.Errorf("app.tsx has %d routes, Routes has %d", n, len(Routes))
	}
	wiz := read("web/src/screens/wizard.tsx")
	want := "export const STEPS = ['" + strings.Join(WizardSteps, "', '") + "'] as const;"
	if !strings.Contains(wiz, want) {
		t.Errorf("wizard.tsx STEPS differ from %v", WizardSteps)
	}
	for _, l := range strings.Fields(read("scripts/screenshot-screens.txt")) {
		if !ValidScreen(l) {
			t.Errorf("scripts/screenshot-screens.txt: %q is not valid", l)
		}
	}
}
