// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"go/ast"
	"go/parser"
	"go/token"
	"runtime"
	"testing"

	"github.com/abuzer1495/voltiovolt/internal/shotnav"
)

func TestWindowSize(t *testing.T) {
	if w, h := windowSize(demoOpts{}); w != defaultWidth || h != defaultHeight {
		t.Fatalf("normal start %dx%d", w, h)
	}
	w, h := windowSize(demoOpts{Demo: true, Screen: "device"})
	if demoToolsEnabled {
		if w != shotnav.Width || h != shotnav.Height {
			t.Fatalf("capture size %dx%d", w, h)
		}
	} else if w != defaultWidth || h != defaultHeight {
		t.Fatalf("production build %dx%d", w, h)
	}
}

// TestRunHasNoSetSize is the regression test of the demo hang: a
// SetSize call before app.Run blocks on the main loop (Wails InvokeSync)
// and the window never opens.
func TestRunHasNoSetSize(t *testing.T) {
	f, err := parser.ParseFile(token.NewFileSet(), "main.go", nil, 0)
	if err != nil {
		t.Fatal(err)
	}
	for _, d := range f.Decls {
		fn, ok := d.(*ast.FuncDecl)
		if !ok || fn.Name.Name != "run" {
			continue
		}
		ast.Inspect(fn.Body, func(n ast.Node) bool {
			if c, ok := n.(*ast.CallExpr); ok {
				if s, ok := c.Fun.(*ast.SelectorExpr); ok && s.Sel.Name == "SetSize" {
					t.Errorf("run calls SetSize before app.Run")
				}
			}
			return true
		})
		return
	}
	t.Fatal("func run not found")
}

// The native dialogs on Linux show the GTK program name as the title.
// application.Options must set Linux.ProgramName to the product name, not
// leave the default (the file name of the program).
func TestLinuxProgramName(t *testing.T) {
	if appName != "VoltioVolt" {
		t.Fatalf("appName %q", appName)
	}
	f, err := parser.ParseFile(token.NewFileSet(), "main.go", nil, 0)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	ast.Inspect(f, func(n ast.Node) bool {
		kv, ok := n.(*ast.KeyValueExpr)
		if !ok {
			return true
		}
		if k, ok := kv.Key.(*ast.Ident); !ok || k.Name != "Linux" {
			return true
		}
		lit, ok := kv.Value.(*ast.CompositeLit)
		if !ok {
			return true
		}
		for _, e := range lit.Elts {
			p, ok := e.(*ast.KeyValueExpr)
			if !ok {
				continue
			}
			if k, ok := p.Key.(*ast.Ident); ok && k.Name == "ProgramName" {
				if v, ok := p.Value.(*ast.Ident); ok && v.Name == "appName" {
					found = true
				}
			}
		}
		return true
	})
	if !found {
		t.Fatal("application.Options has no Linux.ProgramName: appName")
	}
}

// TestCloseAction: a window close hides the window only when a tray icon
// can restore it (usability test u13, finding 14).
func TestCloseAction(t *testing.T) {
	if got := closeAction(true); got != closeHide {
		t.Fatalf("tray host present: %q", got)
	}
	if got := closeAction(false); got != closeMinimise {
		t.Fatalf("no tray host: %q", got)
	}
}

// TestTrayHostNoBus: without a D-Bus session bus there is no tray host,
// and the check does not panic.
func TestTrayHostNoBus(t *testing.T) {
	t.Setenv("DBUS_SESSION_BUS_ADDRESS", "unix:path=/nonexistent/vlt-test-bus")
	if trayHostPresent() && runtime.GOOS == "linux" {
		t.Fatal("tray host reported without a session bus")
	}
}
