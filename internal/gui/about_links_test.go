// SPDX-License-Identifier: AGPL-3.0-or-later

package gui

import (
	"strings"
	"testing"
)

// Usability test u13, finding 32: About had no links to the source code,
// the license and the documentation.
func TestAboutLinks(t *testing.T) {
	m := NewManager("", nil, nil)
	var opened []string
	m.SetOpenURL(func(u string) error { opened = append(opened, u); return nil })
	a := NewAPI(m)
	ai := a.About()
	if ai.Source != SourceURL || ai.LicenseURL != LicenseURL || ai.Docs != DocsURL {
		t.Fatalf("about %+v", ai)
	}
	if !strings.HasPrefix(LicenseURL, SourceURL+"/") || !strings.HasSuffix(LicenseURL, "/LICENSE") {
		t.Fatal(LicenseURL)
	}
	if err := a.OpenLicense(); err != nil || len(opened) != 1 || opened[0] != LicenseURL {
		t.Fatalf("open license: %v %v", err, opened)
	}
	txt := aboutText(defaultMenuTexts["menu.about.text"])
	for _, want := range []string{Version, SourceURL, LicenseURL, DocsURL, "AGPL-3.0-or-later"} {
		if !strings.Contains(txt, want) {
			t.Errorf("about text %q has no %q", txt, want)
		}
	}
	if strings.Contains(txt, "{") {
		t.Errorf("placeholder left: %q", txt)
	}
}
