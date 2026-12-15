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

func TestConvertOptionsMultipart(t *testing.T) {
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseMultipartForm(1024); err != nil {
			t.Error(err)
			return
		}
		defer r.MultipartForm.RemoveAll()
		expected := map[string]string{}
		if calls > 0 {
			expected = map[string]string{"remove_background": "graphic", "enhance": "clean2x", "palette": "#1A2B3C,#FF5500", "geometric_snap": "cad", "store": "false", "remove_checkerboard": "false", "geometry_snap": "standard"}
		}
		if len(r.MultipartForm.Value) != len(expected) {
			t.Errorf("unexpected fields: %v", r.MultipartForm.Value)
		}
		for name, value := range expected {
			if r.FormValue(name) != value {
				t.Errorf("%s = %q, want %q", name, r.FormValue(name), value)
			}
		}
		calls++
		w.Header().Set("Content-Type", "application/json")
		io.WriteString(w, `{"conversion_id":"123e4567-e89b-42d3-a456-426614174000","svg":"<svg/>","format":"svg","paths":1,"processing_ms":2,"optimized_bytes":6,"background_path":"deterministic_solid","enhance_path":"clean2x","checkerboard_detected":false,"stored":false}`)
	}))
	defer server.Close()
	client := NewClient("test-only", WithBaseURL(server.URL))
	no := false
	for _, opts := range []ConvertOptions{{}, {RemoveBackground: "graphic", Enhance: "clean2x", Palette: "#1A2B3C,#FF5500", GeometricSnap: "cad", Store: &no, RemoveCheckerboard: &no, GeometrySnap: "standard"}} {
		value, err := client.Convert(context.Background(), []byte{1}, opts)
		if err != nil {
			t.Fatal(err)
		}
		if value.Stored == nil || bool(*value.Stored) || value.EnhancePath == nil || string(*value.EnhancePath) != "clean2x" {
			t.Fatalf("lost response fields: %+v", value)
		}
	}
	if calls != 2 {
		t.Fatalf("unexpected calls: %d", calls)
	}
}
