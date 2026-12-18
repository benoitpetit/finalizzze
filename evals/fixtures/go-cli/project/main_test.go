package main

import "testing"

func TestBroken(t *testing.T) {
	t.Fatal("pre-existing failure")
}
