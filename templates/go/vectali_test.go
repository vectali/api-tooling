package vectali

import (
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"testing"
)

type failedReader struct{}

func (failedReader) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }

func TestFacadeDefaultsAndReadFailure(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Errorf("unexpected request: %s %s", r.Method, r.URL)
	}))
	defer server.Close()
	client := NewClient("test-only", WithBaseURL(server.URL))
	temp := t.TempDir()
	t.Setenv("TMPDIR", temp)
	_, err := client.Convert(context.Background(), failedReader{})
	if !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("lost reader failure: %v", err)
	}
	entries, err := os.ReadDir(temp)
	if err != nil || len(entries) != 0 {
		t.Fatal("upload left temporary files")
	}
}
