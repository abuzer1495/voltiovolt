// SPDX-License-Identifier: AGPL-3.0-or-later

package gui

import "testing"

// Usability test u18, H6: the system language was Turkish (LANG=tr_TR),
// but the first start was in English.
func TestOSLanguage(t *testing.T) {
	for _, c := range []struct {
		env  map[string]string
		want string
	}{
		{map[string]string{"LANG": "tr_TR.UTF-8"}, "tr"},
		{map[string]string{"LANG": "tr_TR"}, "tr"},
		{map[string]string{"LANG": "tr"}, "tr"},
		{map[string]string{"LANG": "en_US.UTF-8"}, "en"},
		{map[string]string{"LANG": "de_DE.UTF-8"}, "en"},
		{map[string]string{"LC_ALL": "en_US.UTF-8", "LANG": "tr_TR.UTF-8"}, "en"},
		{map[string]string{"LC_ALL": "C", "LANG": "tr_TR.UTF-8"}, "tr"},
		{map[string]string{"LC_MESSAGES": "tr_TR.UTF-8", "LANG": "en_US.UTF-8"}, "tr"},
		{map[string]string{"LANGUAGE": "tr:en", "LANG": "en_US.UTF-8"}, "tr"},
		{map[string]string{"LANGUAGE": "en_US:en", "LANG": "tr_TR.UTF-8"}, "en"},
		{map[string]string{"LANG": "C.UTF-8"}, ""},
		{map[string]string{"LANG": "POSIX"}, ""},
		{map[string]string{}, ""},
	} {
		got := osLanguage(func(k string) string { return c.env[k] })
		if got != c.want {
			t.Errorf("%v: osLanguage = %q, want %q", c.env, got, c.want)
		}
	}
}
