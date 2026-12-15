// SPDX-License-Identifier: AGPL-3.0-or-later

// Package email is the e-mail Channel of the Notification Router
// (VLT-IS-007 TASK 03-00-00-006, Gmail OAuth SEC-045):
//
//  1. Settings: server, port, security (TLS on port 465, or STARTTLS on port
//     587), user name, sender address, receiver addresses (1 to 5), and
//     the authentication mode (SMTP password or Gmail OAuth).
//  2. The SMTP password is the Secret S-04 (Vault ID "smtp.password"). It
//     is read from the Vault only for the authentication of a send.
//  3. The preset "Gmail": smtp.gmail.com, port 465, TLS (Gmail app
//     password), or Sign in with Google (OAuth 2.0, RFC 8252).
//  4. The server certificate is always verified (TLS 1.2 or later). If the
//     server does not offer STARTTLS, or STARTTLS fails, nothing is sent and
//     the password is not used.
//  5. The subject has the format "[VLT][severity] Event".
//  6. Gmail OAuth uses the Gmail API (scope gmail.send) and a loopback
//     redirect on 127.0.0.1. The refresh token is Secret S-02 (Vault ID
//     "gmail.oauth.refresh_token"). SMTP XOAUTH2 is not used: it would
//     require the scope https://mail.google.com/ (full mailbox access).
package email

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"mime"
	"mime/quotedprintable"
	"net"
	"net/smtp"
	"net/textproto"
	"os"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/abuzer1495/voltiovolt/internal/notify"
	"github.com/abuzer1495/voltiovolt/internal/notify/email/oauth"
	"github.com/abuzer1495/voltiovolt/internal/redact"
	"github.com/abuzer1495/voltiovolt/internal/store"
	"github.com/abuzer1495/voltiovolt/internal/vault"
)

// SecretID is the Vault ID of the SMTP password (S-04).
const SecretID = "smtp.password"

// Security modes.
const (
	SecurityTLS      = "tls"      // implicit TLS, port 465
	SecurityStartTLS = "starttls" // STARTTLS, port 587
)

// Settings are the SMTP Settings.
type Settings struct {
	Server   string   `json:"server"`
	Port     int      `json:"port"`
	Security string   `json:"security"`
	User     string   `json:"user"`
	From     string   `json:"from"`
	To       []string `json:"to"`
	Auth     string   `json:"auth"`      // password (default) or gmail_oauth
	ClientID string   `json:"client_id"` // public Google OAuth client ID
}

// Preset is a set of server Settings.
type Preset struct {
	Name     string `json:"name"`
	Server   string `json:"server"`
	Port     int    `json:"port"`
	Security string `json:"security"`
}

// Gmail is the preset "Gmail" (step 3).
var Gmail = Preset{Name: "gmail", Server: "smtp.gmail.com", Port: 465, Security: SecurityTLS}

// ErrNotConfigured: the server, the sender or the receivers are not set.
var ErrNotConfigured = errors.New("email: the SMTP Settings are not complete")

// Reasons of a failed send (usability test u18, K3: the test message
// failed without a reason). A reason is a safe category for the user. It
// has no server name, user name, address or password.
const (
	ReasonHost     = "host"     // the server name was not found (DNS)
	ReasonConnect  = "connect"  // no connection to the server port
	ReasonTimeout  = "timeout"  // the server did not answer in time
	ReasonTLS      = "tls"      // the secure connection failed
	ReasonAuth     = "auth"     // the server refused the user name or the password
	ReasonPassword = "password" // the SMTP password is not in the Vault
)

// SendError is a failed send with a safe Reason (empty: unknown). Err is
// the scrubbed error text (redact.Scrub), the same as before.
type SendError struct {
	Reason string
	Err    error
}

func (e *SendError) Error() string { return e.Err.Error() }
func (e *SendError) Unwrap() error { return e.Err }

// reasonError marks an error of send with its reason.
type reasonError struct {
	reason string
	err    error
}

func (e *reasonError) Error() string { return e.err.Error() }
func (e *reasonError) Unwrap() error { return e.err }

// reasonOf gives the safe reason of a send error, or "".
func reasonOf(err error) string {
	var re *reasonError
	if errors.As(err, &re) {
		return re.reason
	}
	var ne net.Error
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, os.ErrDeadlineExceeded) || (errors.As(err, &ne) && ne.Timeout()) {
		return ReasonTimeout
	}
	var dns *net.DNSError
	if errors.As(err, &dns) {
		return ReasonHost
	}
	var (
		cv *tls.CertificateVerificationError
		rh tls.RecordHeaderError
		al tls.AlertError
		ua x509.UnknownAuthorityError
		hn x509.HostnameError
		ci x509.CertificateInvalidError
	)
	if errors.Is(err, ErrNoStartTLS) || errors.As(err, &cv) || errors.As(err, &rh) || errors.As(err, &al) ||
		errors.As(err, &ua) || errors.As(err, &hn) || errors.As(err, &ci) {
		return ReasonTLS
	}
	var op *net.OpError
	if errors.As(err, &op) && op.Op == "dial" {
		return ReasonConnect
	}
	return ""
}

// ErrNoStartTLS: the server does not offer STARTTLS.
var ErrNoStartTLS = errors.New("email: the server does not offer STARTTLS; nothing is sent")

// Secrets gives the password (internal/vault.Vault).
type Secrets interface {
	Use(ctx context.Context, id string, fn func([]byte) error) error
}

// Config is the configuration of the Mailer.
type Config struct {
	Settings func(ctx context.Context) (Settings, error)
	Secrets  Secrets
	Log      *slog.Logger
	// TLS is the base TLS configuration (tests). It is cloned; ServerName
	// and MinVersion are always set by the Mailer.
	TLS     *tls.Config
	Timeout time.Duration // default 30 s
	Now     func() time.Time
	// OAuth is the Google OAuth client (tests inject fake endpoints).
	// When nil, the production Google endpoints are used.
	OAuth *oauth.Client
}

// Mailer is the e-mail Channel.
type Mailer struct {
	cfg       Config
	mu        sync.Mutex
	flow      *oauthFlow
	oAuth     oauthState
	access    string
	accessExp time.Time
}

// New returns a Mailer.
func New(cfg Config) *Mailer {
	if cfg.Log == nil {
		cfg.Log = slog.Default()
	}
	if cfg.Timeout == 0 {
		cfg.Timeout = 30 * time.Second
	}
	if cfg.Now == nil {
		cfg.Now = time.Now
	}
	return &Mailer{cfg: cfg}
}

// Name is the Channel name.
func (m *Mailer) Name() string { return notify.ChannelEmail }

// Check tells if the Settings are complete and correct.
func (s Settings) Check() error {
	if s.From == "" || len(s.To) == 0 {
		return ErrNotConfigured
	}
	if s.Auth != "" && s.Auth != AuthPassword && s.Auth != AuthGmailOAuth {
		return fmt.Errorf("email: auth %q is not correct", s.Auth)
	}
	if s.Auth != AuthGmailOAuth {
		if s.Server == "" {
			return ErrNotConfigured
		}
		if s.Port < 1 || s.Port > 65535 {
			return fmt.Errorf("email: port %d is not correct", s.Port)
		}
		if s.Security != SecurityTLS && s.Security != SecurityStartTLS {
			return fmt.Errorf("email: security %q is not correct", s.Security)
		}
	}
	if len(s.To) > store.MaxEmailReceivers {
		return fmt.Errorf("email: more than %d receivers", store.MaxEmailReceivers)
	}
	for _, a := range append([]string{s.From}, s.To...) {
		if !store.ValidEmailAddress(a) {
			return fmt.Errorf("email: address %q is not correct", a)
		}
	}
	if strings.ContainsAny(s.User, "\r\n") {
		return errors.New("email: the user name is not correct")
	}
	return nil
}

func (m *Mailer) tlsConfig(server string) *tls.Config {
	var c *tls.Config
	if m.cfg.TLS != nil {
		c = m.cfg.TLS.Clone()
	} else {
		c = &tls.Config{}
	}
	c.ServerName = server
	c.MinVersion = tls.VersionTLS12
	c.InsecureSkipVerify = false
	return c
}

// Send sends the Notification to the receivers.
func (m *Mailer) Send(ctx context.Context, n notify.Notification) error {
	s, err := m.cfg.Settings(ctx)
	if err != nil {
		return err
	}
	if err := s.Check(); err != nil {
		return err
	}
	msg := m.message(s, n)
	var errSend error
	if s.Auth == AuthGmailOAuth {
		errSend = m.sendGmail(ctx, msg)
	} else {
		errSend = m.send(ctx, s, msg)
	}
	if err := errSend; err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return &SendError{Reason: reasonOf(err), Err: fmt.Errorf("email: %s", redact.Scrub(err.Error()))}
	}
	return nil
}

func (m *Mailer) send(ctx context.Context, s Settings, msg []byte) error {
	ctx, cancel := context.WithTimeout(ctx, m.cfg.Timeout)
	defer cancel()
	addr := net.JoinHostPort(s.Server, strconv.Itoa(s.Port))
	d := &net.Dialer{}
	var conn net.Conn
	var err error
	if s.Security == SecurityTLS {
		td := &tls.Dialer{NetDialer: d, Config: m.tlsConfig(s.Server)}
		conn, err = td.DialContext(ctx, "tcp", addr)
	} else {
		conn, err = d.DialContext(ctx, "tcp", addr)
	}
	if err != nil {
		return err
	}
	defer conn.Close()
	if dl, ok := ctx.Deadline(); ok {
		_ = conn.SetDeadline(dl)
	}
	stop := context.AfterFunc(ctx, func() { conn.Close() })
	defer stop()
	c, err := smtp.NewClient(conn, s.Server)
	if err != nil {
		return err
	}
	defer c.Close()
	if s.Security == SecurityStartTLS {
		if err := c.Hello("localhost"); err != nil {
			return err
		}
		if ok, _ := c.Extension("STARTTLS"); !ok {
			return ErrNoStartTLS
		}
		if err := c.StartTLS(m.tlsConfig(s.Server)); err != nil {
			return &reasonError{reason: ReasonTLS, err: fmt.Errorf("STARTTLS failed; nothing is sent: %w", err)}
		}
	}
	if st, ok := c.TLSConnectionState(); !ok || !st.HandshakeComplete {
		return &reasonError{reason: ReasonTLS, err: errors.New("no TLS connection; nothing is sent")}
	}
	if s.User != "" {
		err := m.cfg.Secrets.Use(ctx, SecretID, func(pw []byte) error {
			return c.Auth(smtp.PlainAuth("", s.User, string(pw), s.Server))
		})
		if errors.Is(err, vault.ErrNotFound) {
			return &reasonError{reason: ReasonPassword, err: errors.New("the SMTP password is not set")}
		}
		var te *textproto.Error
		if errors.As(err, &te) {
			// The server answered the AUTH command with an error code.
			return &reasonError{reason: ReasonAuth, err: fmt.Errorf("authentication: %w", err)}
		}
		if err != nil {
			return fmt.Errorf("authentication: %w", err)
		}
	}
	if err := c.Mail(s.From); err != nil {
		return err
	}
	for _, to := range s.To {
		if err := c.Rcpt(to); err != nil {
			return err
		}
	}
	w, err := c.Data()
	if err != nil {
		return err
	}
	if _, err := w.Write(msg); err != nil {
		return err
	}
	if err := w.Close(); err != nil {
		return err
	}
	return c.Quit()
}

// oneLine removes CR, LF and other control characters (no header
// injection).
func oneLine(s string) string {
	return strings.Map(func(r rune) rune {
		if r < 0x20 || r == 0x7f {
			return ' '
		}
		return r
	}, s)
}

// message makes the RFC 5322 message: UTF-8 text, quoted-printable.
func (m *Mailer) message(s Settings, n notify.Notification) []byte {
	var b bytes.Buffer
	id := make([]byte, 12)
	_, _ = rand.Read(id)
	host := s.From[strings.LastIndexByte(s.From, '@')+1:]
	subject := oneLine(n.Subject)
	fmt.Fprintf(&b, "From: %s\r\n", s.From)
	fmt.Fprintf(&b, "To: %s\r\n", strings.Join(s.To, ", "))
	fmt.Fprintf(&b, "Subject: %s\r\n", mime.QEncoding.Encode("utf-8", subject))
	fmt.Fprintf(&b, "Date: %s\r\n", m.cfg.Now().Format(time.RFC1123Z))
	fmt.Fprintf(&b, "Message-ID: <%s@%s>\r\n", hex.EncodeToString(id), host)
	b.WriteString("MIME-Version: 1.0\r\n")
	b.WriteString("Content-Type: text/plain; charset=utf-8\r\n")
	b.WriteString("Content-Transfer-Encoding: quoted-printable\r\n")
	b.WriteString("X-Mailer: VoltioVolt\r\n\r\n")
	qp := quotedprintable.NewWriter(&b)
	text := strings.ReplaceAll(strings.ReplaceAll(n.Text, "\r\n", "\n"), "\n", "\r\n")
	_, _ = qp.Write([]byte(text + "\r\n"))
	_ = qp.Close()
	return b.Bytes()
}

// StoreSettings reads the SMTP Settings from the Store.
func StoreSettings(st *store.Store) func(ctx context.Context) (Settings, error) {
	return func(ctx context.Context) (Settings, error) {
		var s Settings
		for _, f := range []struct {
			key string
			out any
		}{
			{store.SettingEmailServer, &s.Server}, {store.SettingEmailPort, &s.Port}, {store.SettingEmailSecurity, &s.Security},
			{store.SettingEmailUser, &s.User}, {store.SettingEmailFrom, &s.From}, {store.SettingEmailTo, &s.To},
			{store.SettingEmailAuth, &s.Auth}, {store.SettingEmailOAuthClientID, &s.ClientID},
		} {
			v, err := st.GetSetting(ctx, f.key)
			if err != nil {
				return Settings{}, err
			}
			if err := json.Unmarshal(v.Value, f.out); err != nil {
				return Settings{}, err
			}
		}
		return s, nil
	}
}
