// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"go/ast"
	"go/parser"
	"go/token"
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
