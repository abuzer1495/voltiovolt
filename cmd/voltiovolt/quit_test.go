// SPDX-License-Identifier: AGPL-3.0-or-later

package main

import (
	"testing"
	"time"
)

// Usability test u18, H1: File > Exit > "Quit" did not quit, because the
// dialog Show call returned before the click. askQuit waits for the click.
func TestAskQuitWaitsForTheClick(t *testing.T) {
	got := askQuit(func(onQuit, _ func()) {
		go func() {
			time.Sleep(50 * time.Millisecond)
			onQuit()
		}()
	}, 5*time.Second)
	if !got {
		t.Fatal("Quit clicked after Show returned: askQuit = false, want true")
	}
}

func TestAskQuitCancel(t *testing.T) {
	got := askQuit(func(_, onCancel func()) {
		go func() {
			time.Sleep(20 * time.Millisecond)
			onCancel()
		}()
	}, 5*time.Second)
	if got {
		t.Fatal("Cancel clicked: askQuit = true, want false")
	}
}

func TestAskQuitClickBeforeShowReturns(t *testing.T) {
	// A dialog that waits in Show (a modal dialog) calls the answer first.
	if !askQuit(func(onQuit, _ func()) { onQuit() }, time.Second) {
		t.Fatal("Quit clicked in Show: askQuit = false, want true")
	}
}

func TestAskQuitNoAnswer(t *testing.T) {
	if askQuit(func(_, _ func()) {}, 30*time.Millisecond) {
		t.Fatal("no answer: askQuit = true, want false")
	}
}

func TestAskQuitOnlyFirstAnswer(t *testing.T) {
	if askQuit(func(onQuit, onCancel func()) { onCancel(); onQuit() }, time.Second) {
		t.Fatal("first answer Cancel: askQuit = true, want false")
	}
}
