// SPDX-License-Identifier: AGPL-3.0-or-later

package engine

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/abuzer1495/voltiovolt/internal/device"
	"github.com/abuzer1495/voltiovolt/internal/ipc/wire"
	"github.com/abuzer1495/voltiovolt/internal/notify"
	"github.com/abuzer1495/voltiovolt/internal/sim"
)

// TestPowerFailureDesktopNotification: usability test u13, finding 26 (no
// desktop notification at a power failure). With the default Settings a
// subscribed VLT GUI gets the "notification" push of ON_BATTERY.
func TestPowerFailureDesktopNotification(t *testing.T) {
	if testing.Short() {
		t.Skip("about 10 seconds")
	}
	ctx := context.Background()
	m := sim.NewModel(sim.ProfileQ1)
	s := sim.New(m)
	ex := &fakeExecutor{ch: make(chan string, 4)}
	_, addr := startTestDaemon(t, dataDir(t), &testOnlyDEKProvider{dek: testOnlyDEK()}, withSim(s, ex))
	c := dialTest(t, addr)
	if err := c.SetPIN(ctx, pin1); err != nil {
		t.Fatal(err)
	}
	if err := c.Login(ctx, pin1); err != nil {
		t.Fatal(err)
	}
	if err := c.SetDeviceSettings(ctx, map[string]any{"device.transport": "serial", "device.serial_port": "/dev/ttySIM0"}); err != nil {
		t.Fatal(err)
	}
	waitFor(t, 30*time.Second, "device connected", func() bool {
		ds, err := c.DeviceStatus(ctx)
		return err == nil && ds.State == device.StateConnected
	})
	if err := c.Subscribe(ctx); err != nil {
		t.Fatal(err)
	}
	m.SetMains(false)
	deadline := time.After(20 * time.Second)
	for {
		select {
		case p := <-c.Pushes():
			if p.Push != wire.PushNotification {
				continue
			}
			var n notify.Notification
			if err := json.Unmarshal(p.Data, &n); err != nil {
				t.Fatal(err)
			}
			if n.Type == "ON_BATTERY" {
				if n.Subject == "" || n.Text == "" {
					t.Fatalf("empty notification %+v", n)
				}
				return
			}
		case <-deadline:
			t.Fatal("no desktop notification for ON_BATTERY")
		}
	}
}
