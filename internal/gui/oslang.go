// SPDX-License-Identifier: AGPL-3.0-or-later

package gui

import (
	"os"
	"strings"
)

// OSLanguage gives the language of the operating system from the locale
// variables: "tr" for Turkish, "en" for an other language, "" when no
// variable is set (for example on Windows, where the WebView gives the
// language). Usability test u18, H6: on Linux, the WebView gives "en-US"
// when the locale of the system is not available to it, also with
// LANG=tr_TR.UTF-8. The front end uses this value when the WebView does
// not give Turkish and no language is stored.
func (a *API) OSLanguage() string {
	return osLanguage(os.Getenv)
}

// osLanguage reads the variables in the order of GNU gettext: LANGUAGE,
// LC_ALL, LC_MESSAGES, LANG. An empty value, "C" and "POSIX" are not a
// language.
func osLanguage(getenv func(string) string) string {
	for _, k := range []string{"LANGUAGE", "LC_ALL", "LC_MESSAGES", "LANG"} {
		v := getenv(k)
		if k == "LANGUAGE" {
			v, _, _ = strings.Cut(v, ":")
		}
		v = strings.ToLower(strings.TrimSpace(v))
		base, _, _ := strings.Cut(v, ".")
		if base == "" || base == "c" || base == "posix" {
			continue
		}
		if base == "tr" || strings.HasPrefix(base, "tr_") || strings.HasPrefix(base, "tr-") {
			return "tr"
		}
		return "en"
	}
	return ""
}
