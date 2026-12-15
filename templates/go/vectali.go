package vectali

import (
	"bufio"
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/vectali/vectali-go/internal/forge"
)

type Conversion = forge.Conversion
type BillingSummary = forge.BillingSummary
type Health = forge.HealthStatus200

type Client struct {
	api     *forge.Client
	initErr error
}

type ClientOption = forge.Option

func WithBaseURL(origin string) ClientOption { return forge.WithBaseURL(origin) }

func WithTimeout(timeout time.Duration) ClientOption { return forge.WithTimeout(timeout) }

func NewClient(apiKey string, options ...ClientOption) *Client {
	defaults := []forge.Option{
		forge.WithTimeout(260 * time.Second),
		forge.WithBearerToken(apiKey),
		forge.WithHeader("User-Agent", "vectali-go/"+version),
	}
	api, err := forge.NewClient(append(defaults, options...)...)
	return &Client{api: api, initErr: err}
}

// ResponseError retains the HTTP diagnostics. Unwrap exposes the Forge error.
type ResponseError struct {
	Response *http.Response
	Err      error
}

func (e *ResponseError) Error() string { return e.Err.Error() }
func (e *ResponseError) Unwrap() error { return e.Err }

func responseError(err error) error {
	var failure *forge.APIError
	if !errors.As(err, &failure) {
		return err
	}
	return &ResponseError{
		Response: &http.Response{
			StatusCode: failure.StatusCode,
			Header:     failure.Headers,
			Body:       io.NopCloser(bytes.NewReader(failure.Body)),
		},
		Err: err,
	}
}

func (c *Client) Health(ctx context.Context) (*Health, error) {
	if c.initErr != nil {
		return nil, c.initErr
	}
	value, err := c.api.Health(ctx)
	if err != nil {
		return nil, responseError(err)
	}
	return &value, nil
}

func (c *Client) GetAllowance(ctx context.Context) (*BillingSummary, error) {
	if c.initErr != nil {
		return nil, c.initErr
	}
	value, err := c.api.GetAllowance(ctx)
	if err != nil {
		return nil, responseError(err)
	}
	return &value, nil
}

type ConvertOptions struct {
	Filename           string
	IdempotencyKey     string
	RemoveBackground   string
	RemoveCheckerboard *bool
	Enhance            string
	Palette            string
	GeometricSnap      string
	GeometrySnap       string
	Store              *bool
}

// Convert accepts []byte, an io.Reader, or a filesystem path string.
func (c *Client) Convert(ctx context.Context, image any, options ...ConvertOptions) (*Conversion, error) {
	if c.initErr != nil {
		return nil, c.initErr
	}
	var opts ConvertOptions
	if len(options) > 0 {
		opts = options[0]
	}
	var reader io.Reader
	switch input := image.(type) {
	case []byte:
		if len(input) > maxImageBytes {
			return nil, errImageSize
		}
		reader = bytes.NewReader(input)
	case string:
		file, err := os.Open(input)
		if err != nil {
			return nil, err
		}
		defer file.Close()
		reader = file
	case io.Reader:
		reader = input
	default:
		return nil, errors.New("image must be bytes, a path or a reader")
	}
	if opts.Filename == "" {
		opts.Filename = "image.png"
		if named, ok := reader.(interface{ Name() string }); ok {
			opts.Filename = named.Name()
		}
	}
	name := filepath.Base(opts.Filename)
	if name == "." || name == ".." || name == string(filepath.Separator) {
		return nil, errors.New("invalid filename")
	}
	buffered := bufio.NewReader(reader)
	if _, err := buffered.Peek(1); err != nil {
		if errors.Is(err, io.EOF) {
			return nil, errImageSize
		}
		return nil, err
	}
	if opts.IdempotencyKey == "" {
		var key [16]byte
		if _, err := rand.Read(key[:]); err != nil {
			return nil, err
		}
		key[6] = (key[6] & 15) | 64
		key[8] = (key[8] & 63) | 128
		opts.IdempotencyKey = fmt.Sprintf("%x-%x-%x-%x-%x", key[:4], key[4:6], key[6:8], key[8:10], key[10:])
	}
	value, err := c.api.ConvertImage(ctx, forge.ConvertImageRequest{
		Body: forge.ConvertImageBody{Image: forge.File{
			Filename: name,
			Contents: &uploadReader{reader: buffered, remaining: maxImageBytes},
		},
			RemoveBackground:   optionalString[forge.ConvertImageBodyRemoveBackground](opts.RemoveBackground),
			Enhance:            optionalString[forge.ConvertImageBodyEnhance](opts.Enhance),
			Palette:            optionalString[string](opts.Palette),
			GeometricSnap:      optionalString[forge.ConvertImageBodyGeometricSnap](opts.GeometricSnap),
			GeometrySnap:       optionalString[forge.ConvertImageBodyGeometrySnap](opts.GeometrySnap),
			RemoveCheckerboard: optionalBool[forge.ConvertImageBodyRemoveCheckerboard](opts.RemoveCheckerboard),
			Store:              optionalBool[forge.ConvertImageBodyStore](opts.Store),
		},
		IdempotencyKey: &opts.IdempotencyKey,
	})
	if err != nil {
		return nil, responseError(err)
	}
	return &value, nil
}

func optionalString[T ~string](value string) *T {
	if value == "" {
		return nil
	}
	converted := T(value)
	return &converted
}

func optionalBool[T ~string](value *bool) *T {
	if value == nil {
		return nil
	}
	converted := T(strconv.FormatBool(*value))
	return &converted
}

var errImageSize = fmt.Errorf("image must contain 1 to %d bytes", maxImageBytes)

type uploadReader struct {
	reader    *bufio.Reader
	remaining int
}

func (r *uploadReader) Read(buffer []byte) (int, error) {
	if r.remaining == 0 {
		// Read one byte past the limit so a large image cannot be sent as a truncated multipart upload.
		_, err := r.reader.Peek(1)
		if err == nil {
			err = errImageSize
		}
		return 0, err
	}
	n, err := r.reader.Read(buffer[:min(len(buffer), r.remaining)])
	r.remaining -= n
	return n, err
}

func (c *Client) ConvertImage(ctx context.Context, image any, options ...ConvertOptions) (*Conversion, error) {
	return c.Convert(ctx, image, options...)
}

func (c *Client) Download(ctx context.Context, id, format string) ([]byte, error) {
	if c.initErr != nil {
		return nil, c.initErr
	}
	response, err := c.api.GetVector(ctx, forge.GetVectorRequest{
		ConversionID: id,
		Format:       forge.GetVectorFormat(format),
	})
	if err != nil {
		return nil, responseError(err)
	}
	return response.Body, nil
}

func (c *Client) GetVector(ctx context.Context, id, format string) ([]byte, error) {
	return c.Download(ctx, id, format)
}
