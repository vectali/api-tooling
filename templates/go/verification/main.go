// Local transport contract test. No production credentials or credits are used.
package main

import (
	"bytes"
	"context"
	"errors"
	"os"

	vectali "github.com/vectali/vectali-go"
)

func check(ok bool) {
	if !ok {
		panic("SDK contract assertion failed")
	}
}
func client(token string) *vectali.Client {
	return vectali.NewClient(token, vectali.WithBaseURL(os.Getenv("VECTALI_TEST_ORIGIN")))
}
func main() {
	c := client("test-valid")
	ctx := context.Background()
	health, e := c.Health(ctx)
	check(e == nil && bool(health.Ok))
	b, e := c.GetAllowance(ctx)
	check(e == nil && b.FreeAPIConversions.Remaining == 2)
	id := ""
	data, e := os.ReadFile(os.Getenv("VECTALI_TEST_IMAGE"))
	check(e == nil)
	stream, e := os.Open(os.Getenv("VECTALI_TEST_IMAGE"))
	check(e == nil)
	defer stream.Close()
	for i, image := range []any{os.Getenv("VECTALI_TEST_IMAGE"), data, stream} {
		opts := vectali.ConvertOptions{Filename: "sticker.png", IdempotencyKey: "fixture-idempotency-001"}
		if i > 0 {
			store, checker := i == 1, i == 2
			opts.Enhance, opts.Palette, opts.Store, opts.RemoveCheckerboard = "clean2x", "#1A2B3C,#FF5500", &store, &checker
			if i == 1 {
				opts.RemoveBackground, opts.GeometricSnap = "graphic", "cad"
			} else {
				opts.GeometrySnap = "standard"
			}
		}
		v, e := c.Convert(ctx, image, opts)
		check(e == nil)
		id = v.ConversionID
		check(v.Svg != "" && v.Paths == 1)
		check(v.BackgroundPath != nil && string(*v.BackgroundPath) == "deterministic_solid")
		check(v.EnhancePath != nil && string(*v.EnhancePath) == "clean2x")
		check(v.CheckerboardDetected != nil && !*v.CheckerboardDetected)
		check((i == 2 && v.Stored != nil && !bool(*v.Stored)) || (i != 2 && v.Stored == nil))
		check(v.ReusedResult != nil && *v.ReusedResult == (i > 0))
		used := 0
		if i == 0 {
			used = 1
		}
		check(v.AllowanceUsedThisCall != nil && int(*v.AllowanceUsedThisCall) == used)
	}

	for _, format := range []string{"svg", "pdf", "eps", "dxf"} {
		data, e := c.Download(ctx, id, format)
		check(e == nil)
		check(bytes.Equal(data, []byte{37, 80, 68, 70, 0, 128, 255}))
	}
	for token, status := range map[string]int{"test-revoked": 401, "test-rate-limit": 429, "test-redirect": 302} {
		c := client(token)
		_, e := c.GetAllowance(ctx)
		var failure *vectali.ResponseError
		check(errors.As(e, &failure))
		r := failure.Response
		check(e != nil && r.StatusCode == status)
		check(r.Header.Get("X-Vectali-Request-Id") == "fixture-request")
		if status == 429 {
			check(r.Header.Get("Retry-After") == "20")
		}
	}
	_, e = client("test-revoked").Convert(ctx, data, vectali.ConvertOptions{Filename: "sticker.png", IdempotencyKey: "fixture-idempotency-001"})
	check(e != nil)
	_, e = client("test-revoked").Download(ctx, id, "pdf")
	check(e != nil)
	_, e = stream.Stat()
	check(e == nil)
	files, e := os.ReadDir(os.Getenv("VECTALI_TEST_TEMP"))
	check(e == nil && len(files) == 0)

}
