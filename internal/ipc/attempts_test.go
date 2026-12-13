// SPDX-License-Identifier: AGPL-3.0-or-later

package ipc

import (
	"context"
	"testing"

	"github.com/abuzer1495/voltiovolt/internal/auth"
	"github.com/abuzer1495/voltiovolt/internal/ipc/client"
	"github.com/abuzer1495/voltiovolt/internal/ipc/client/typed"
	"github.com/abuzer1495/voltiovolt/internal/ipc/wire"
)

// TestAuthStatusAttemptsLeft: auth.status tells the GUI how many incorrect
// PINs are possible before the block (usability test u13, finding 11).
func TestAuthStatusAttemptsLeft(t *testing.T) {
	ctx := context.Background()
	e := newEnv(t)
	c := typed.New(e.ln.dial(t))
	if _, err := c.Hello(ctx); err != nil {
		t.Fatal(err)
	}
	if err := c.SetPIN(ctx, testPIN); err != nil {
		t.Fatal(err)
	}
	if err := c.Logout(ctx); err != nil {
		t.Fatal(err)
	}
	if as, err := c.AuthStatus(ctx); err != nil || as.AttemptsLeft != 0 {
		t.Fatalf("no failure yet: %+v %v", as, err)
	}
	for i := 1; i < auth.MaxFailures; i++ {
		if err := c.Login(ctx, "0000xx11"); client.Code(err) != wire.CodePINIncorrect {
			t.Fatalf("incorrect PIN %d: %v", i, err)
		}
		as, err := c.AuthStatus(ctx)
		if err != nil || as.AttemptsLeft != auth.MaxFailures-i || as.BlockUntil != "" {
			t.Fatalf("after %d failures: %+v %v", i, as, err)
		}
	}
	if err := c.Login(ctx, "0000xx11"); client.Code(err) != wire.CodePINIncorrect {
		t.Fatalf("last incorrect PIN: %v", err)
	}
	as, err := c.AuthStatus(ctx)
	if err != nil || as.BlockUntil == "" || as.AttemptsLeft != 0 {
		t.Fatalf("blocked: %+v %v", as, err)
	}
}
