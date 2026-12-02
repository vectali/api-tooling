package vectali

import (
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"testing"
	"time"
)

type failedReader struct{}

func (failedReader) Read([]byte) (int, error) { return 0, io.ErrUnexpectedEOF }
func TestFacadeDefaultsAndReadFailure(t *testing.T) {
	client := NewClient("test-only")
	transport := client.api.cfg.HTTPClient
	if transport.Timeout != 260*time.Second || transport.Jar != nil || transport.CheckRedirect(nil, nil) != http.ErrUseLastResponse {
		t.Fatal("unsafe transport defaults")
	}
	t.Setenv("TMPDIR", t.TempDir())
	_, err := client.Convert(context.Background(), failedReader{})
	if !errors.Is(err, io.ErrUnexpectedEOF) {
		t.Fatalf("lost reader failure: %v", err)
	}
	entries, err := os.ReadDir(os.Getenv("TMPDIR"))
	if err != nil || len(entries) != 0 {
		t.Fatal("upload left temporary files")
	}
}
