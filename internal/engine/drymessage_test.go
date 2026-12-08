// SPDX-License-Identifier: AGPL-3.0-or-later

package engine

import (
	"testing"

	"github.com/abuzer1495/voltiovolt/internal/demo"
	"github.com/abuzer1495/voltiovolt/internal/policy"
)

// TestClearDryRunMessage is the regression test of the sticky banner
// "Test: the computer would shut down now." (GUI row 16): the text stays
// only while the dry-run shutdown request of an active policy is
// current.
func TestClearDryRunMessage(t *testing.T) {
	l := &live{tmode: &testMode{}, demo: demo.New()}
	set := func() {
		l.tmode.SetMessage(TestShutdownMessage)
		l.demo.SetShutdownMessage(demo.ShutdownMessageEN)
	}
	set()
	l.clearDryRunMessage(policy.Countdown{Requested: true}, true)
	if l.tmode.Message() != TestShutdownMessage || l.demo.ShutdownMessage() != demo.ShutdownMessageEN {
		t.Fatal("the text of a current request was removed")
	}
	for name, c := range map[string]struct {
		cd     policy.Countdown
		active bool
	}{
		"mains returned or cancel": {policy.Countdown{}, true},
		"new countdown":            {policy.Countdown{Active: true, Cancelable: true, Remaining: 10}, true},
		"policy deactivated":       {policy.Countdown{Requested: true}, false},
	} {
		set()
		l.clearDryRunMessage(c.cd, c.active)
		if l.tmode.Message() != "" || l.demo.ShutdownMessage() != "" {
			t.Errorf("%s: text stays %q %q", name, l.tmode.Message(), l.demo.ShutdownMessage())
		}
	}
	// No test connection, no demo session: no panic.
	(&live{}).clearDryRunMessage(policy.Countdown{}, false)
}
