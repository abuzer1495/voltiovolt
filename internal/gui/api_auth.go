// SPDX-License-Identifier: AGPL-3.0-or-later

package gui

import (
	"github.com/abuzer1495/voltiovolt/internal/ipc/client"
	"github.com/abuzer1495/voltiovolt/internal/ipc/wire"
)

// PIN rules of VLT-IS-003 TASK 03-00-00-005 (internal/auth). The front end
// shows them; vltd checks them.
const (
	MinPINLength = 6
	MaxPINLength = 64
)

// PINRules are the PIN rules for the "Set PIN" screen.
type PINRules struct {
	Min int `json:"min"`
	Max int `json:"max"`
}

// Rules returns the PIN rules.
func (a *API) Rules() PINRules { return PINRules{Min: MinPINLength, Max: MaxPINLength} }

// AuthStatus calls auth.status: PIN set, elevated, block time.
func (a *API) AuthStatus() (AuthInfo, error) {
	c, cancel := ctx()
	defer cancel()
	a.m.refreshAuth(c)
	a.m.mu.Lock()
	defer a.m.mu.Unlock()
	if a.m.c == nil {
		return AuthInfo{}, wrap(ErrNotConnected)
	}
	return a.m.auth, nil
}

// SetPIN calls auth.set_pin. At first start it needs no elevation; after
// that it is the PIN change and needs the elevated state. After the first
// PIN the GUI starts status.subscribe.
func (a *API) SetPIN(pin string) error {
	c, cancel := ctx()
	defer cancel()
	err := a.m.call(c, func(cl *client.Client) error { return cl.SetPIN(c, pin) })
	if err != nil {
		return wrap(err)
	}
	// OD-50: the connection that set the PIN keeps the elevated state.
	if cl := a.m.client(); cl != nil {
		a.m.readIdle(c, cl)
	}
	a.m.setElevated(true)
	a.m.subscribe(c)
	a.m.refreshAuth(c)
	return nil
}

// Touch is the keep-alive after user input in the VLT GUI (keyboard,
// mouse; VLT-IS-011 OD-52). It sends auth.touch at most one time in each
// 30 seconds. Polling and push messages do not call it.
func (a *API) Touch() {
	c, cancel := ctx()
	defer cancel()
	a.m.touch(c)
}

// ChangePIN calls auth.set_pin with the current PIN: a PIN change needs
// the current PIN (usability test u13, finding 12). As after SetPIN,
// the connection keeps the elevated state.
func (a *API) ChangePIN(current, pin string) error {
	c, cancel := ctx()
	defer cancel()
	err := a.m.call(c, func(cl *client.Client) error { return cl.ChangePIN(c, current, pin) })
	if err != nil {
		a.m.refreshAuth(c)
		return wrap(err)
	}
	if cl := a.m.client(); cl != nil {
		a.m.readIdle(c, cl)
	}
	a.m.setElevated(true)
	a.m.refreshAuth(c)
	return nil
}

// RemovePIN calls auth.remove_pin. It needs the current PIN. After a
// success, no PIN is set (VLT-IS-008 TASK 03-00-00-003).
func (a *API) RemovePIN(pin string) error {
	c, cancel := ctx()
	defer cancel()
	err := a.m.call(c, func(cl *client.Client) error { return cl.RemovePIN(c, pin) })
	a.m.refreshAuth(c)
	return wrap(err)
}

// ForgotPIN calls auth.forgot_pin (VLT-IS-009 OD-40, portable mode).
// The confirmation text must be "RESET". It removes the PIN, resets
// the Vault (all Secrets) and makes the Shutdown Policy inactive.
func (a *API) ForgotPIN(confirmation string) error {
	if confirmation != wire.ForgotPINConfirmation {
		return &Error{Code: wire.CodeInvalid}
	}
	c, cancel := ctx()
	defer cancel()
	err := a.m.call(c, func(cl *client.Client) error { return cl.ForgotPIN(c, confirmation) })
	a.m.refreshAuth(c)
	return wrap(err)
}

// Login calls auth.login. The GUI is unlocked (elevated) after it.
func (a *API) Login(pin string) error {
	c, cancel := ctx()
	defer cancel()
	err := a.m.call(c, func(cl *client.Client) error { return cl.Login(c, pin) })
	if err != nil {
		a.m.refreshAuth(c)
		return wrap(err)
	}
	if cl := a.m.client(); cl != nil {
		a.m.readIdle(c, cl)
	}
	a.m.setElevated(true)
	a.m.refreshAuth(c)
	return nil
}

// Logout calls auth.logout (the "Lock" button and the tray menu).
func (a *API) Logout() error {
	c, cancel := ctx()
	defer cancel()
	err := a.m.call(c, func(cl *client.Client) error { return cl.Logout(c) })
	a.m.setElevated(false)
	a.m.armLock()
	return wrap(err)
}
