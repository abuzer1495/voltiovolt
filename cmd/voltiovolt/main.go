// SPDX-License-Identifier: AGPL-3.0-or-later

// Command voltiovolt is the portable VLT application (VLT-IS-008): the
// VLT GUI and the monitoring engine in one process. The binary is
// VoltioVolt.exe on Windows and voltiovolt on Linux. The GUI connects to
// the engine through net.Pipe (no named pipe, no Unix socket).
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"

	"github.com/abuzer1495/voltiovolt/internal/appicon"
	"github.com/abuzer1495/voltiovolt/internal/audit"
	"github.com/abuzer1495/voltiovolt/internal/device"
	"github.com/abuzer1495/voltiovolt/internal/engine"
	"github.com/abuzer1495/voltiovolt/internal/gui"
	"github.com/abuzer1495/voltiovolt/internal/ipc"
	"github.com/abuzer1495/voltiovolt/internal/ipc/client"
	"github.com/abuzer1495/voltiovolt/internal/logging"
	"github.com/abuzer1495/voltiovolt/internal/policy"
	"github.com/abuzer1495/voltiovolt/internal/portable"
	"github.com/abuzer1495/voltiovolt/internal/shotnav"
	"github.com/abuzer1495/voltiovolt/internal/shutdown"
	"github.com/abuzer1495/voltiovolt/internal/transport"
	"github.com/abuzer1495/voltiovolt/internal/vault"
	vltversion "github.com/abuzer1495/voltiovolt/internal/version"
)

//go:embed all:frontend
var assets embed.FS

// version is set at build time with -ldflags "-X main.version=...".
var version = "0.0.0-dev"

// Exact English texts of VLT-IS-008 TASK 03-00-00-001 steps 5.1 and 5.2.
// The dialogs show the text of the current language (tray.stillMonitoring
// and tray.quitConfirm, sent by the front end with the tray texts); these
// English texts are the defaults before the front end has started.
const (
	TextStillMonitoring = "VoltioVolt continues to monitor the UPS in the tray."
	TextQuitConfirm     = "If you quit, VoltioVolt stops the monitoring and the automatic shutdown."
)

func main() {
	fs := flag.NewFlagSet("VoltioVolt", flag.ContinueOnError)
	fs.SetOutput(os.Stderr)
	showVersion := fs.Bool("version", false, "print the version and exit")
	selfTest := fs.Bool("self-test", false, "start with the simulator, run a short check and stop")
	testConn := fs.Bool("test-connection", false, "with --self-test: use the test connection (vlt-simulator on the local stream)")
	expectDialect := fs.String("expect-dialect", "megatec", "with --self-test --test-connection: "+dialectChoices())
	expectEvent := fs.String("expect-event", "", "with --self-test --test-connection: wait for this Event (for example ON_BATTERY)")
	dataDirFlag := fs.String("data-dir", "", "data folder (default: the portable data folder)")
	demoFlag := fs.Bool("demo", false, "start in Demo mode (test builds only)")
	demoScreen := fs.String("demo-screen", "", "open this screen in a test build (for screenshots)")
	demoLang := fs.String("lang", "", "interface language in a test build: en or tr")
	demoMode := fs.String("ui-mode", "", "simple or expert in a test build")
	demoReady := fs.String("demo-ready-file", "", "write this file when the demo window is ready (test builds)")
	if err := fs.Parse(os.Args[1:]); err != nil {
		os.Exit(2)
	}
	if *showVersion {
		fmt.Println("VoltioVolt", version)
		return
	}
	dir := *dataDirFlag
	if dir == "" {
		var err error
		dir, err = portable.DataDir()
		if err != nil {
			fmt.Fprintln(os.Stderr, "VoltioVolt:", err)
			os.Exit(1)
		}
	}
	opt := demoOpts{Demo: *demoFlag, Screen: *demoScreen, Lang: *demoLang, Mode: *demoMode, ReadyFile: *demoReady}
	if opt.any() && !demoToolsEnabled {
		fmt.Fprintln(os.Stderr, "VoltioVolt: --demo, --demo-screen, --lang, --ui-mode and --demo-ready-file are only available in test builds")
		os.Exit(2)
	}
	if err := checkDemoOpts(opt); err != nil {
		fmt.Fprintln(os.Stderr, "VoltioVolt:", err)
		os.Exit(2)
	}
	if opt.any() {
		if err := prepareDemo(dir, opt); err != nil {
			fmt.Fprintln(os.Stderr, "VoltioVolt:", err)
			os.Exit(1)
		}
	}
	if !validDialect(*expectDialect) {
		fmt.Fprintf(os.Stderr, "VoltioVolt: --expect-dialect must be %s\n", dialectChoices())
		os.Exit(2)
	}
	if *testConn && !*selfTest {
		fmt.Fprintln(os.Stderr, "VoltioVolt: --test-connection needs --self-test")
		os.Exit(2)
	}
	if *selfTest {
		var err error
		if *testConn {
			err = SelfTestConnection(dir, SelfTestOpts{ExpectDialect: *expectDialect, ExpectEvent: *expectEvent})
		} else {
			err = SelfTest(dir)
		}
		if err != nil {
			fmt.Fprintln(os.Stderr, "VoltioVolt self-test:", err)
			os.Exit(1)
		}
		return
	}
	if err := run(dir, opt); err != nil {
		fmt.Fprintln(os.Stderr, "VoltioVolt:", err)
		os.Exit(1)
	}
}

// checkDemoOpts checks the values of the test-build capture flags. An
// error is a usage error (exit code 2).
func checkDemoOpts(opt demoOpts) error {
	if opt.Lang != "" && opt.Lang != "en" && opt.Lang != "tr" {
		return errors.New("--lang must be en or tr")
	}
	if opt.Mode != "" && opt.Mode != "simple" && opt.Mode != "expert" {
		return errors.New("--ui-mode must be simple or expert")
	}
	if opt.Screen != "" && !shotnav.ValidScreen(opt.Screen) {
		return fmt.Errorf("--demo-screen %q is not known; use a screen (%s), simple, expert, help, wizard or wizard/<step> (%s)",
			opt.Screen, strings.Join(shotnav.Routes, ", "), strings.Join(shotnav.WizardSteps, ", "))
	}
	return nil
}

type portableAutostart struct{}

func (portableAutostart) Enabled() (bool, error) { return portable.AutostartEnabled() }
func (portableAutostart) Set(on bool) error      { return portable.SetAutostart(on) }

// startEngine starts the monitoring engine with an in-process pipe.
// CheckPerms is false: portable mode does not check or change the ACL
// (VLT-IS-008 01-20-00, SEC-102).
func startEngine(dir string, log *slog.Logger, closer io.Closer, listen func() (net.Listener, ipc.PeerCheck, error), opts ...func(*engine.Config)) (*engine.Daemon, error) {
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, err
	}
	cfg := engine.Config{
		DataDir:    dir,
		CheckPerms: false,
		Provider:   vault.NewPortableProvider,
		Listen:     listen,
		Log:        log,
		LogCloser:  closer,
		Version:    version,
		Lister:     device.OSLister(transport.Options{Timeout: device.ResponseTimeout}),
		Scanner:    device.RealScanner(),
		MakeExecutor: func(forceClose func() bool, au *audit.Log) policy.Executor {
			return shutdown.New(shutdown.Options{ForceClose: forceClose, Audit: au, Log: log})
		},
	}
	for _, o := range opts {
		o(&cfg)
	}
	d := engine.New(cfg)
	if err := d.Start(context.Background()); err != nil {
		return nil, err
	}
	return d, nil
}

// secondInstanceExit is the exit code when VoltioVolt runs already: this
// start shows the window of the running VoltioVolt and stops.
const secondInstanceExit = 3

// singleInstance is the single instance option of the application.
func singleInstance() *application.SingleInstanceOptions {
	return &application.SingleInstanceOptions{
		UniqueID: instanceID,
		ExitCode: secondInstanceExit,
		OnSecondInstanceLaunch: func(application.SecondInstanceData) {
			if w := application.Get().Window.Current(); w != nil {
				w.Show()
				w.Focus()
			}
		},
	}
}

// alreadyRunningText is the message of a second start (finding 24: a
// second start stopped without a message, after it had started a second
// engine on the same UPS port).
func alreadyRunningText(id string) string {
	return fmt.Sprintf("VoltioVolt runs already (single instance %s). This start shows its window and stops with exit code %d. "+
		"Quit the running VoltioVolt from its tray menu first, or use a test build (its single instance name is different).",
		id, secondInstanceExit)
}

// handOver tells the user that VoltioVolt runs already and gives the
// start to the running instance. It does not return.
func handOver(dir string) {
	msg := alreadyRunningText(instanceID)
	fmt.Fprintln(os.Stderr, "VoltioVolt:", msg)
	if log, closer, err := logging.Open(dir); err == nil {
		log.Warn("second start", "message", msg)
		_ = closer.Close()
	}
	// application.New finds the running instance, sends it this start and
	// exits with secondInstanceExit.
	application.New(application.Options{Name: appName, SingleInstance: singleInstance()})
	// The running instance stopped in the meantime.
	fmt.Fprintln(os.Stderr, "VoltioVolt: the running VoltioVolt stopped; start VoltioVolt again")
	os.Exit(secondInstanceExit)
}

func run(dir string, opt demoOpts) error {
	// The check is before the engine starts: a second engine would open
	// the UPS port and the data folder of the running one.
	if instanceRunning(instanceID) {
		handOver(dir)
	}
	log, closer, err := logging.Open(dir)
	if err != nil {
		return fmt.Errorf("logging: %w", err)
	}
	ln := ipc.NewPipeListener()
	var engOpts []func(*engine.Config)
	if demoToolsEnabled && opt.any() {
		engOpts = append(engOpts, withDemoStore(opt))
	}
	d, err := startEngine(dir, log, closer, func() (net.Listener, ipc.PeerCheck, error) {
		return ln, ipc.InProcessCheck, nil
	}, engOpts...)
	if err != nil {
		ln.Close()
		return err
	}

	dist, err := fs.Sub(assets, "frontend/dist")
	if err != nil {
		d.Stop(context.Background())
		return err
	}
	if _, err := fs.Stat(dist, "index.html"); err != nil {
		d.Stop(context.Background())
		return fmt.Errorf("the front end is not built (run npm run build in web/): %w", err)
	}

	m := gui.NewManager("", nil, log)
	m.SetMode(gui.ModePortable)
	m.SetDial(func(ctx context.Context, addr string) (*client.Client, error) {
		c, err := ln.Dial()
		if err != nil {
			return nil, err
		}
		return client.New(c), nil
	})
	m.SetAutostart(portableAutostart{})
	m.SetDataDir(dir)
	m.SetFirstRun(gui.FileFirstRun{Dir: dir})

	api := gui.NewAPI(m)
	osn := newOSNotifier(log)
	m.OnNotify(osn.show)
	ctx, cancel := context.WithCancel(context.Background())

	var stopping sync.Once
	stopAll := func() {
		stopping.Do(func() {
			cancel()
			m.Close()
			sctx, scancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer scancel()
			_ = d.Stop(sctx)
			_ = ln.Close()
		})
	}

	app := application.New(application.Options{
		Name:        appName,
		Description: "VoltioVolt UPS Management",
		// GTK shows the program name in the title bar of the native
		// dialogs (About, the tray hint, the quit question). Without it
		// the title is the file name, for example voltiovolt-linux-prod.
		Linux:    application.LinuxOptions{ProgramName: appName},
		Icon:     appicon.PNG(256),
		Services: []application.Service{application.NewService(api), application.NewService(osn)},
		Assets: application.AssetOptions{
			Handler: cspHandler(application.BundledAssetFileServer(dist)),
		},
		SingleInstance: singleInstance(),
		OnShutdown:     func() { stopAll() },
	})
	m.SetEmitter(emitter{app})
	m.SetOpenURL(app.Browser.OpenURL)
	width, height := windowSize(opt)
	win := app.Window.NewWithOptions(application.WebviewWindowOptions{
		Name:      "main",
		Title:     vltversion.WindowTitle(version),
		Linux:     application.LinuxWindow{Icon: appicon.PNG(256)},
		Width:     width,
		Height:    height,
		MinWidth:  gui.MinWindowWidth,
		MinHeight: gui.MinWindowHeight,
		URL:       "/",
	})
	var hinted, hintedMin sync.Once
	win.RegisterHook(events.Common.WindowClosing, func(e *application.WindowEvent) {
		e.Cancel()
		if closeAction(trayHost()) == closeMinimise {
			// No tray host (Linux desktop without a StatusNotifier
			// panel): a hidden window cannot come back, because there
			// is no tray icon. Minimise it, so that the taskbar or
			// Alt+Tab can restore it (usability test u13, finding 14).
			win.Minimise()
			// Usability test u18, K16: tell one time that the monitoring
			// continues and where the window is.
			hintedMin.Do(func() {
				showHintOnce(app, filepath.Join(dir, minimiseHintMarker), dialogTexts(m.TrayTexts()).StillMonitoringMinimised)
			})
			return
		}
		win.Hide()
		hinted.Do(func() {
			showStillMonitoring(app, dir, m.TrayTexts())
		})
	})
	watchWindow(app, win)
	if demoToolsEnabled && opt.any() {
		win.RegisterHook(events.Common.WindowRuntimeReady, func(*application.WindowEvent) {
			if js := demoNavJS(opt.Screen); js != "" {
				win.ExecJS(js)
			}
			demoReadyTouch(opt.ReadyFile)
		})
	}
	m.SetMinSizeFunc(func(w, h int) { win.SetMinSize(w, h) })
	setupNative(app, win, m, func() { confirmAndQuit(app, m.TrayTexts(), stopAll) })
	setupTray(app, win, m, api, func() { confirmAndQuit(app, m.TrayTexts(), stopAll) })
	go m.Run(ctx)
	return app.Run()
}

// Results of closeAction.
const (
	closeHide     = "hide"     // hide the window; the tray icon restores it
	closeMinimise = "minimise" // no tray icon: minimise the window
)

// trayHost reports whether a tray icon is visible. A variable, so that a
// test can replace it.
var trayHost = trayHostPresent

// closeAction is the action of a window close: hide the window only when a
// tray icon can restore it.
func closeAction(trayVisible bool) string {
	if trayVisible {
		return closeHide
	}
	return closeMinimise
}

// watchWindow sends gui.EventWindow when the window is minimised, hidden
// or shown again: the History screen stops its live updates while the
// window is not visible (VLT-IS-011 TASK 03-00-00-002).
func watchWindow(app *application.App, win *application.WebviewWindow) {
	state := func(visible bool) func(*application.WindowEvent) {
		return func(*application.WindowEvent) { app.Event.Emit(gui.EventWindow, gui.WindowState{Visible: visible}) }
	}
	win.OnWindowEvent(events.Common.WindowMinimise, state(false))
	win.OnWindowEvent(events.Common.WindowHide, state(false))
	win.OnWindowEvent(events.Common.WindowUnMinimise, state(true))
	win.OnWindowEvent(events.Common.WindowRestore, state(true))
	win.OnWindowEvent(events.Common.WindowShow, state(true))
}

// windowSize is the first size of the main window. A test build with the
// capture flags uses the capture size (VLT-IS-009). The size is given in
// the window options: a call of SetSize before app.Run waits for the main
// loop, which has not started yet, and the window never opens.
func windowSize(opt demoOpts) (int, int) {
	if demoToolsEnabled && opt.any() {
		return shotnav.Width, shotnav.Height
	}
	return defaultWidth, defaultHeight
}

// appName is the product name of the application and, on Linux, the
// program name for the window manager.
const appName = "VoltioVolt"

// Default size of the main window.
const (
	defaultWidth  = 1100
	defaultHeight = 760
)

// quitDialogTexts are the texts of the native dialogs in the current
// language, with the English texts of VLT-IS-008 as the defaults.
type quitDialogTexts struct{ StillMonitoring, StillMonitoringMinimised, QuitConfirm, Quit, Cancel string }

func dialogTexts(tx gui.TrayTexts) quitDialogTexts {
	tx = tx.WithDefaults()
	return quitDialogTexts{StillMonitoring: tx.StillMonitoring, StillMonitoringMinimised: tx.StillMonitoringMinimised,
		QuitConfirm: tx.QuitConfirm, Quit: tx.Quit, Cancel: tx.Cancel}
}

func showStillMonitoring(app *application.App, dir string, tx gui.TrayTexts) {
	showHintOnce(app, filepath.Join(dir, ".tray-hint-shown"), dialogTexts(tx).StillMonitoring)
}

// minimiseHintMarker is the file of the data folder that records that the
// hint of a minimised window was shown (one time for a data folder).
const minimiseHintMarker = ".minimise-hint-shown"

// showHintOnce shows the information dialog msg when the file marker does
// not exist, and writes the marker.
func showHintOnce(app *application.App, marker, msg string) {
	if !hintNeeded(marker) {
		return
	}
	app.Dialog.Info().SetTitle("VoltioVolt").SetMessage(msg).Show()
}

// hintNeeded reports whether the hint of marker was not shown yet, and
// records it as shown.
func hintNeeded(marker string) bool {
	if _, err := os.Stat(marker); err == nil {
		return false
	}
	_ = os.WriteFile(marker, []byte("1\n"), 0o600)
	return true
}

// confirmAndQuit asks "Quit?" and, after "Quit", stops VoltioVolt. It
// waits for the answer: the Show call of a Wails dialog does not wait for
// the click (usability test u18, H1: "Quit" in File > Exit did not quit).
// Call it outside the UI thread, because it waits.
func confirmAndQuit(app *application.App, tx gui.TrayTexts, stop func()) {
	q := dialogTexts(tx)
	ok := askQuit(func(onQuit, onCancel func()) {
		d := app.Dialog.Question()
		d.SetTitle("VoltioVolt")
		d.SetMessage(q.QuitConfirm)
		d.AddButton(q.Quit).OnClick(onQuit)
		no := d.AddButton(q.Cancel).OnClick(onCancel)
		d.SetDefaultButton(no)
		d.SetCancelButton(no)
		d.Show()
	}, confirmTimeout)
	if ok {
		stop()
		app.Quit()
	}
}

// askQuit calls show with the two answers and waits for one of them. Show
// can return before the click. It returns true only for "Quit". No answer
// before the timeout is "Cancel".
func askQuit(show func(onQuit, onCancel func()), timeout time.Duration) bool {
	res := make(chan bool, 1)
	answer := func(v bool) func() {
		return func() {
			select {
			case res <- v:
			default:
			}
		}
	}
	show(answer(true), answer(false))
	select {
	case v := <-res:
		return v
	case <-time.After(timeout):
		return false
	}
}

// emitter sends Wails events.
type emitter struct{ app *application.App }

func (e emitter) Emit(name string, data any) { e.app.Event.Emit(name, data) }

func cspHandler(h http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", gui.CSP)
		w.Header().Set("X-Content-Type-Options", "nosniff")
		h.ServeHTTP(w, r)
	})
}
