package vectali

import (
	"bytes"
	"context"
	"crypto/rand"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

// Client owns the generated transport and all temporary upload/download files.
// Calls never retry automatically. Borrowed readers remain open.
type Client struct {
	api   *APIClient
	token string
}
type ClientOption func(*Configuration)

func WithBaseURL(origin string) ClientOption {
	return func(c *Configuration) { c.Servers = ServerConfigurations{{URL: origin}} }
}
func WithTimeout(timeout time.Duration) ClientOption {
	return func(c *Configuration) { c.HTTPClient.Timeout = timeout }
}
func NewClient(apiKey string, options ...ClientOption) *Client {
	config := NewConfiguration()
	config.HTTPClient = &http.Client{Timeout: 260 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	for _, option := range options {
		option(config)
	}
	return &Client{api: NewAPIClient(config), token: apiKey}
}

// ResponseError retains HTTP diagnostics and the generated error.
type ResponseError struct {
	Response *http.Response
	Err      error
}

func (e *ResponseError) Error() string { return e.Err.Error() }
func (e *ResponseError) Unwrap() error { return e.Err }
func responseError(r *http.Response, err error) error {
	if err == nil {
		return nil
	}
	return &ResponseError{Response: r, Err: err}
}
func (c *Client) context(ctx context.Context) context.Context {
	return context.WithValue(ctx, ContextAccessToken, c.token)
}
func (c *Client) Health(ctx context.Context) (*Health200Response, error) {
	v, r, e := c.api.DefaultAPI.Health(context.WithValue(ctx, ContextAccessToken, struct{}{})).Execute()
	return v, responseError(r, e)
}
func (c *Client) GetAllowance(ctx context.Context) (*BillingSummary, error) {
	v, r, e := c.api.DefaultAPI.GetAllowance(c.context(ctx)).Execute()
	return v, responseError(r, e)
}

type ConvertOptions struct {
	Filename       string
	IdempotencyKey string
}

// Convert accepts []byte, an io.Reader, or a filesystem path string.
func (c *Client) Convert(ctx context.Context, image any, options ...ConvertOptions) (*Conversion, error) {
	var opts ConvertOptions
	if len(options) > 0 {
		opts = options[0]
	}
	var reader io.Reader
	switch image := image.(type) {
	case []byte:
		reader = bytes.NewReader(image)
	case string:
		f, e := os.Open(image)
		if e != nil {
			return nil, e
		}
		defer f.Close()
		reader = f
		if opts.Filename == "" {
			opts.Filename = filepath.Base(image)
		}
	case io.Reader:
		reader = image
		if f, ok := image.(interface{ Name() string }); ok && opts.Filename == "" {
			opts.Filename = filepath.Base(f.Name())
		}
	default:
		return nil, fmt.Errorf("image must be bytes, a path or a reader")
	}
	data, e := io.ReadAll(io.LimitReader(reader, 10*1024*1024+1))
	if e != nil {
		return nil, e
	}
	if len(data) == 0 || len(data) > 10*1024*1024 {
		return nil, fmt.Errorf("image must contain 1–10485760 bytes")
	}
	if opts.Filename == "" {
		opts.Filename = "image.png"
	}
	if opts.IdempotencyKey == "" {
		key := make([]byte, 16)
		if _, e = rand.Read(key); e != nil {
			return nil, e
		}
		key[6] = (key[6] & 15) | 64
		key[8] = (key[8] & 63) | 128
		opts.IdempotencyKey = fmt.Sprintf("%x-%x-%x-%x-%x", key[0:4], key[4:6], key[6:8], key[8:10], key[10:16])
	}
	dir, e := os.MkdirTemp("", "vectali-upload-")
	if e != nil {
		return nil, e
	}
	defer os.RemoveAll(dir)
	name := filepath.Base(opts.Filename)
	if name == "." || name == string(filepath.Separator) {
		return nil, fmt.Errorf("invalid filename")
	}
	f, e := os.Create(filepath.Join(dir, name))
	if e != nil {
		return nil, e
	}
	defer f.Close()
	if _, e = f.Write(data); e != nil {
		return nil, e
	}
	if _, e = f.Seek(0, io.SeekStart); e != nil {
		return nil, e
	}
	v, r, e := c.api.DefaultAPI.ConvertImage(c.context(ctx)).Image(f).IdempotencyKey(opts.IdempotencyKey).Execute()
	return v, responseError(r, e)
}
func (c *Client) ConvertImage(ctx context.Context, image any, options ...ConvertOptions) (*Conversion, error) {
	return c.Convert(ctx, image, options...)
}
func (c *Client) Download(ctx context.Context, id, format string) ([]byte, error) {
	f, r, e := c.api.DefaultAPI.GetVector(c.context(ctx), id, format).Execute()
	if f != nil {
		defer os.Remove(f.Name())
		defer f.Close()
	}
	if e != nil {
		return nil, responseError(r, e)
	}
	if f == nil {
		return nil, fmt.Errorf("empty vector response")
	}
	return io.ReadAll(f)
}
func (c *Client) GetVector(ctx context.Context, id, format string) ([]byte, error) {
	return c.Download(ctx, id, format)
}
