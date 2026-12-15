// SPDX-License-Identifier: AGPL-3.0-or-later

package ipc

import (
	"context"
	"encoding/json"
	"errors"
	"strconv"
	"time"

	"github.com/abuzer1495/voltiovolt/internal/audit"
	"github.com/abuzer1495/voltiovolt/internal/ipc/wire"
	"github.com/abuzer1495/voltiovolt/internal/notify"
	"github.com/abuzer1495/voltiovolt/internal/notify/email"
	emailoauth "github.com/abuzer1495/voltiovolt/internal/notify/email/oauth"
	"github.com/abuzer1495/voltiovolt/internal/notify/telegram"
	"github.com/abuzer1495/voltiovolt/internal/redact"
	"github.com/abuzer1495/voltiovolt/internal/store"
)

// ChannelControl is the Notification part of vltd (VLT-IS-007 TASK
// 03-00-00-007): the Router and the Telegram Channel.
type ChannelControl interface {
	// Names returns the Channel names in the order of the Router.
	Names() []string
	// SendTest sends a test message on one Channel at once.
	SendTest(ctx context.Context, channel string) error
	StartPairing() (code string, expires time.Time, err error)
	Pairing() (active bool, expires time.Time)
	TelegramChats(ctx context.Context) ([]store.TelegramChat, error)
	RemoveTelegramChat(ctx context.Context, id int64) error
	StartEmailOAuth(ctx context.Context, clientID string, clientSecret []byte) (authURL, redirect string, err error)
	EmailOAuthStatus(ctx context.Context) (email.OAuthStatus, error)
	DisconnectEmailOAuth(ctx context.Context) error
}

// emailKeys maps the names of channels.settings.set to the Setting keys of
// the e-mail Channel.
var emailKeys = map[string]string{
	"server":    store.SettingEmailServer,
	"port":      store.SettingEmailPort,
	"security":  store.SettingEmailSecurity,
	"user":      store.SettingEmailUser,
	"from":      store.SettingEmailFrom,
	"to":        store.SettingEmailTo,
	"auth":      store.SettingEmailAuth,
	"client_id": store.SettingEmailOAuthClientID,
}

var emailOrder = []string{"server", "port", "security", "user", "from", "to", "auth", "client_id"}

// channelSecret is the Vault ID of the Secret of a Channel ("" = none).
func channelSecret(name string) string {
	switch name {
	case notify.ChannelTelegram:
		return telegram.SecretID
	case notify.ChannelEmail:
		return email.SecretID
	}
	return ""
}

func (cn *conn) channelInfo(ctx context.Context, name string) (wire.ChannelInfo, error) {
	b := cn.s.b
	ci := wire.ChannelInfo{Name: name}
	ek, sk, ok := notify.SettingKeys(name)
	if !ok {
		return ci, errors.New("unknown channel")
	}
	if s, err := b.Store.GetSetting(ctx, ek); err == nil {
		_ = json.Unmarshal(s.Value, &ci.Enabled)
	}
	if s, err := b.Store.GetSetting(ctx, sk); err == nil {
		_ = json.Unmarshal(s.Value, &ci.MinSeverity)
	}
	if id := channelSecret(name); id != "" {
		st, err := b.Vault.SecretStatus(ctx, id)
		if err != nil {
			return ci, err
		}
		ci.Secret = &wire.SecretStatusResult{ID: st.ID, Set: st.Set, Hint: st.Hint, UpdatedAt: st.UpdatedAt}
	}
	switch name {
	case notify.ChannelEmail:
		ci.Settings = map[string]json.RawMessage{}
		for _, k := range emailOrder {
			s, err := b.Store.GetSetting(ctx, emailKeys[k])
			if err != nil {
				return ci, err
			}
			ci.Settings[k] = s.Value
		}
		st, err := b.Channels.EmailOAuthStatus(ctx)
		if err != nil {
			return ci, err
		}
		ci.OAuth = &wire.EmailOAuthStatus{
			Auth: st.Auth, Connected: st.Connected, ClientIDSet: st.ClientIDSet,
			Pending: st.Pending, Error: st.Error,
		}
	case notify.ChannelTelegram:
		if on, exp := b.Channels.Pairing(); on {
			// The code is shown only once, in the result of
			// telegram.pair.start.
			ci.Pairing = &wire.TelegramPairResult{Expires: exp.UTC().Format(time.RFC3339)}
		}
		chats, err := b.Channels.TelegramChats(ctx)
		if err != nil {
			return ci, err
		}
		ci.Chats = len(chats)
	}
	return ci, nil
}

func knownChannel(b Backend, name string) bool {
	for _, n := range b.Channels.Names() {
		if n == name {
			return true
		}
	}
	return false
}

// testError maps a channels.test error to a wire error. The message has no
// Secret (redact.Scrub).
func testError(err error) *wire.Error {
	switch {
	case errors.Is(err, email.ErrNotConfigured):
		return invalid("the e-mail Settings are not complete")
	case errors.Is(err, errNoChat):
		return invalid("no paired Telegram chat")
	case errors.Is(err, notify.ErrNoChannel):
		return invalid("unknown channel")
	}
	return &wire.Error{Code: sendFailedCode(err), Message: redact.Scrub(err.Error())}
}

// sendReasonCodes are the error codes of the reasons of a failed e-mail
// send (usability test u18, K3).
var sendReasonCodes = map[string]string{
	email.ReasonHost:     wire.CodeSendHost,
	email.ReasonConnect:  wire.CodeSendConnect,
	email.ReasonTimeout:  wire.CodeSendTimeout,
	email.ReasonTLS:      wire.CodeSendTLS,
	email.ReasonAuth:     wire.CodeSendAuth,
	email.ReasonPassword: wire.CodeSendPassword,
}

// sendFailedCode is the error code of a failed test message: the code of
// the safe reason, or CodeSendFailed when the reason is not known. The
// router stops a slow Channel with its send timeout (context deadline).
func sendFailedCode(err error) string {
	var se *email.SendError
	if errors.As(err, &se) {
		if c, ok := sendReasonCodes[se.Reason]; ok {
			return c
		}
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return wire.CodeSendTimeout
	}
	return wire.CodeSendFailed
}

var errNoChat = errors.New("no paired chat")

// errNoToken: Telegram cannot be on without a bot token.
var errNoToken = errors.New("the Telegram bot token is not set")

// dispatchChannels serves the Channel methods (VLT-IS-007 TASK
// 03-00-00-007). The access rules (elevated for all changes) are in
// methodAccess.
func (cn *conn) dispatchChannels(ctx context.Context, req wire.Request) (any, *wire.Error) {
	b := cn.s.b
	if b.Channels == nil {
		return nil, unavailable("notification channels")
	}
	switch req.Method {
	case wire.MethodChannelsList:
		if err := wire.Strict(req.Params, &wire.NoParams{}); err != nil {
			return nil, bad(err)
		}
		res := wire.ChannelsListResult{Presets: []wire.EmailPreset{{Name: email.Gmail.Name, Server: email.Gmail.Server, Port: email.Gmail.Port, Security: email.Gmail.Security}}}
		for _, n := range b.Channels.Names() {
			ci, err := cn.channelInfo(ctx, n)
			if err != nil {
				return nil, internal()
			}
			res.Channels = append(res.Channels, ci)
		}
		return res, nil

	case wire.MethodChannelsSettingsSet:
		var p wire.ChannelSettingsParams
		if err := wire.Strict(req.Params, &p); err != nil {
			return nil, bad(err)
		}
		if !knownChannel(b, p.Channel) {
			return nil, invalid("unknown channel")
		}
		ek, sk, _ := notify.SettingKeys(p.Channel)
		values := map[string]json.RawMessage{}
		order := []string{}
		add := func(k string, v json.RawMessage) { values[k] = v; order = append(order, k) }
		if p.Enabled != nil {
			v, _ := json.Marshal(*p.Enabled)
			add(ek, v)
		}
		if p.MinSeverity != nil {
			v, _ := json.Marshal(*p.MinSeverity)
			add(sk, v)
		}
		if len(p.Settings) > 0 {
			if p.Channel != notify.ChannelEmail {
				return nil, invalid("this channel has no other Settings")
			}
			for _, k := range emailOrder {
				if v, ok := p.Settings[k]; ok {
					add(emailKeys[k], v)
				}
			}
			for k := range p.Settings {
				if _, ok := emailKeys[k]; !ok {
					return nil, invalid("not an e-mail Setting: " + k)
				}
			}
		}
		if len(values) == 0 {
			return nil, invalid("no Setting to change")
		}
		// Live GUI test (finding 1): Telegram on without a bot token
		// was saved, and the poller failed with "secret not set".
		if p.Channel == notify.ChannelTelegram && p.Enabled != nil && *p.Enabled {
			st, err := b.Vault.SecretStatus(ctx, channelSecret(p.Channel))
			if err != nil {
				return nil, internal()
			}
			if !st.Set {
				return nil, invalid(errNoToken.Error())
			}
		}
		if err := checkAll(values); err != nil {
			return nil, invalid(err.Error())
		}
		for _, k := range order {
			ver, err := b.Store.SetSetting(ctx, k, values[k], audit.ActorGUI)
			if err != nil {
				cn.record(ctx, "settings_set", k, "failure", map[string]any{"reason": err.Error()})
				if errors.Is(err, store.ErrVaultUnavailable) {
					return nil, &wire.Error{Code: wire.CodeVaultUnavailable, Message: "vault not available"}
				}
				return nil, invalid(err.Error())
			}
			cn.record(ctx, "settings_set", k, "success", map[string]any{"version": ver, "value": values[k]})
		}
		return wire.OKResult{OK: true}, nil

	case wire.MethodChannelsTest:
		var p wire.ChannelParams
		if err := wire.Strict(req.Params, &p); err != nil {
			return nil, bad(err)
		}
		if !knownChannel(b, p.Channel) {
			return nil, invalid("unknown channel")
		}
		err := error(nil)
		if p.Channel == notify.ChannelTelegram {
			if chats, e := b.Channels.TelegramChats(ctx); e == nil && len(chats) == 0 {
				err = errNoChat
			}
		}
		if err == nil {
			err = b.Channels.SendTest(ctx, p.Channel)
		}
		if err != nil {
			cn.record(ctx, "channel_test", p.Channel, "failure", map[string]any{"reason": err.Error()})
			return nil, testError(err)
		}
		cn.record(ctx, "channel_test", p.Channel, "success", nil)
		return wire.OKResult{OK: true}, nil

	case wire.MethodTelegramPairStart:
		if err := wire.Strict(req.Params, &wire.NoParams{}); err != nil {
			return nil, bad(err)
		}
		code, exp, err := b.Channels.StartPairing()
		if err != nil {
			return nil, internal()
		}
		// The code is not written to the audit log.
		cn.record(ctx, "telegram_pair_start", "telegram", "success", map[string]any{"expires": exp.UTC().Format(time.RFC3339)})
		return wire.TelegramPairResult{Code: code, Expires: exp.UTC().Format(time.RFC3339)}, nil

	case wire.MethodTelegramChatsList:
		if err := wire.Strict(req.Params, &wire.NoParams{}); err != nil {
			return nil, bad(err)
		}
		chats, err := b.Channels.TelegramChats(ctx)
		if err != nil {
			return nil, internal()
		}
		res := wire.TelegramChatsResult{Chats: make([]wire.TelegramChat, 0, len(chats))}
		for _, c := range chats {
			res.Chats = append(res.Chats, wire.TelegramChat{ChatID: c.ID, Name: c.Name, PairedAt: c.PairedAt.UTC().Format(time.RFC3339)})
		}
		return res, nil

	case wire.MethodTelegramChatsRemove:
		var p wire.TelegramChatParams
		if err := wire.Strict(req.Params, &p); err != nil {
			return nil, bad(err)
		}
		target := strconv.FormatInt(p.ChatID, 10)
		if err := b.Channels.RemoveTelegramChat(ctx, p.ChatID); err != nil {
			if errors.Is(err, store.ErrNotFound) {
				return nil, &wire.Error{Code: wire.CodeNotFound, Message: "chat not paired"}
			}
			cn.record(ctx, "telegram_chat_remove", target, "failure", map[string]any{"reason": err.Error()})
			return nil, internal()
		}
		cn.record(ctx, "telegram_chat_remove", target, "success", nil)
		return wire.OKResult{OK: true}, nil

	case wire.MethodEmailOAuthStart:
		var p wire.EmailOAuthStartParams
		if err := wire.Strict(req.Params, &p); err != nil {
			return nil, bad(err)
		}
		secret := []byte(p.ClientSecret)
		p.ClientSecret = ""
		url, redirect, err := b.Channels.StartEmailOAuth(ctx, p.ClientID, secret)
		clear(secret)
		if err != nil {
			cn.record(ctx, "email_oauth_start", "email", "failure", map[string]any{"reason": redact.Scrub(err.Error())})
			return nil, &wire.Error{Code: wire.CodeInvalid, Message: redact.Scrub(err.Error())}
		}
		cn.record(ctx, "email_oauth_start", "email", "success", nil)
		return wire.EmailOAuthStartResult{AuthorizationURL: url, RedirectURI: redirect}, nil

	case wire.MethodEmailOAuthDisconnect:
		if err := wire.Strict(req.Params, &wire.NoParams{}); err != nil {
			return nil, bad(err)
		}
		err := b.Channels.DisconnectEmailOAuth(ctx)
		if err != nil && !errors.Is(err, emailoauth.ErrRevoke) {
			cn.record(ctx, "email_oauth_disconnect", "email", "failure", map[string]any{"reason": redact.Scrub(err.Error())})
			return nil, &wire.Error{Code: wire.CodeSendFailed, Message: redact.Scrub(err.Error())}
		}
		cn.record(ctx, "email_oauth_disconnect", "email", "success", nil)
		if errors.Is(err, emailoauth.ErrRevoke) {
			return nil, &wire.Error{Code: wire.CodeSendFailed, Message: err.Error()}
		}
		return wire.OKResult{OK: true}, nil
	}
	return nil, &wire.Error{Code: wire.CodeUnknownMethod, Message: "unknown method"}
}
