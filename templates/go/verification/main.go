// Local transport contract test. No production credentials or credits are used.
package main

import (
	"bytes"
	"context"
	"fmt"
	vectali "github.com/vectali/vectali-go"
	"io"
	"net/http"
	"os"
	"time"
)

func check(ok bool) {
	if !ok {
		panic("SDK contract assertion failed")
	}
}
func client(token string) (*vectali.APIClient, context.Context) {
	config := vectali.NewConfiguration()
	config.Servers = vectali.ServerConfigurations{{URL: os.Getenv("VECTALI_TEST_ORIGIN")}}
	config.HTTPClient = &http.Client{Timeout: 260 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	return vectali.NewAPIClient(config), context.WithValue(context.Background(), vectali.ContextAccessToken, token)
}
func main() {
	c, ctx := client("test-valid")
	_, r, e := c.DefaultAPI.Health(ctx).Execute()
	check(e == nil && r.StatusCode == 200)
	b, _, e := c.DefaultAPI.GetAllowance(ctx).Execute()
	check(e == nil && b.ApiCredits.Available == 2)
	id := ""
	for i := 0; i < 2; i++ {
		f, e := os.Open(os.Getenv("VECTALI_TEST_IMAGE"))
		check(e == nil)
		v, _, e := c.DefaultAPI.ConvertImage(ctx).Image(f).IdempotencyKey("fixture-idempotency-001").Execute()
		f.Close()
		check(e == nil)
		id = v.ConversionId
		check(v.GetReusedResult() == (i == 1))
		check(fmt.Sprint(v.GetAllowanceUsedThisCall()) == fmt.Sprint(1-i))
	}
	for _, format := range []string{"svg", "pdf", "eps", "dxf"} {
		f, _, e := c.DefaultAPI.GetVector(ctx, id, format).Execute()
		check(e == nil)
		data, e := io.ReadAll(f)
		check(e == nil)
		f.Close()
		os.Remove(f.Name())
		check(bytes.Equal(data, []byte{37, 80, 68, 70, 0, 128, 255}))
	}
	for token, status := range map[string]int{"test-revoked": 401, "test-rate-limit": 429, "test-redirect": 302} {
		c, ctx := client(token)
		_, r, e := c.DefaultAPI.GetAllowance(ctx).Execute()
		check(e != nil && r.StatusCode == status)
		check(r.Header.Get("X-Vectali-Request-Id") == "fixture-request")
		if status == 429 {
			check(r.Header.Get("Retry-After") == "20")
		}
	}
}
