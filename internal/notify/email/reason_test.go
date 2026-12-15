// SPDX-License-Identifier: AGPL-3.0-or-later
package email

import (
	"bytes"
	"context"
	"crypto/tls"
	"crypto/x509"
	"errors"
	"fmt"
	"net"
	"os"
	"strings"
	"testing"
)

// sendReason sends with s and returns the Reason of the SendError.
func sendReason(t *testing.T, m *Mailer) string {
	t.Helper()
	err := m.Send(context.Background(), note)
	var se *SendError
	if !errors.As(err, &se) {
		t.Fatalf("no SendError: %v", err)
	}
	if strings.Contains(se.Error(), fakePassword()) {
		t.Fatal("password in the error")
	}
	return se.Reason
}

// TestSendErrorReasons: a failed send has a safe reason (usability test
// u18, K3: "The test message was not sent" had no reason).
func TestSendErrorReasons(t *testing.T) {
	cert, pool := newCert(t)

	closed := newFakeSMTP(t, cert, true, false)
	closed.ln.Close()
	if r := sendReason(t, mailer(settings(closed.port(), SecurityTLS), pool, &bytes.Buffer{})); r != ReasonConnect {
		t.Errorf("closed port: %q", r)
	}

	untrusted := newFakeSMTP(t, cert, true, false)
	if r := sendReason(t, mailer(settings(untrusted.port(), SecurityTLS), x509.NewCertPool(), &bytes.Buffer{})); r != ReasonTLS {
		t.Errorf("untrusted certificate: %q", r)
	}

	noStart := newFakeSMTP(t, cert, false, false)
	if r := sendReason(t, mailer(settings(noStart.port(), SecurityStartTLS), pool, &bytes.Buffer{})); r != ReasonTLS {
		t.Errorf("no STARTTLS: %q", r)
	}

	startFail := newFakeSMTP(t, cert, false, true)
	if r := sendReason(t, mailer(settings(startFail.port(), SecurityStartTLS), x509.NewCertPool(), &bytes.Buffer{})); r != ReasonTLS {
		t.Errorf("STARTTLS failed: %q", r)
	}

	noPw := newFakeSMTP(t, cert, true, false)
	s := settings(noPw.port(), SecurityTLS)
	m := New(Config{Settings: func(context.Context) (Settings, error) { return s, nil }, Secrets: fakeSecrets{}, TLS: &tls.Config{RootCAs: pool}})
	if r := sendReason(t, m); r != ReasonPassword {
		t.Errorf("no password: %q", r)
	}

	refused := newFakeSMTP(t, cert, true, false)
	refused.mu.Lock()
	refused.rejectAuth = true
	refused.mu.Unlock()
	if r := sendReason(t, mailer(settings(refused.port(), SecurityTLS), pool, &bytes.Buffer{})); r != ReasonAuth {
		t.Errorf("AUTH refused: %q", r)
	}
	if refused.has("MAIL") {
		t.Fatal("MAIL after a refused AUTH")
	}
}

func TestReasonOf(t *testing.T) {
	for _, c := range []struct {
		err  error
		want string
	}{
		{&net.DNSError{Err: "no such host", Name: "smtp.example.invalid", IsNotFound: true}, ReasonHost},
		{fmt.Errorf("dial: %w", os.ErrDeadlineExceeded), ReasonTimeout},
		{context.DeadlineExceeded, ReasonTimeout},
		{&net.OpError{Op: "dial", Net: "tcp", Err: errors.New("connection refused")}, ReasonConnect},
		{x509.UnknownAuthorityError{}, ReasonTLS},
		{ErrNoStartTLS, ReasonTLS},
		{errors.New("EOF"), ""},
	} {
		if got := reasonOf(c.err); got != c.want {
			t.Errorf("%v: %q, want %q", c.err, got, c.want)
		}
	}
}
