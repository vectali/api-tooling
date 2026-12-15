import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, writeFile, rm, mkdir, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const image = Buffer.from([137, 80, 78, 71, 0, 128, 255]);
const binary = Buffer.from([37, 80, 68, 70, 0, 128, 255]);
const id = "123e4567-e89b-42d3-a456-426614174000";
const billing = {
  mode: "test",
  availablePlans: ["api_starter"],
  freeExports: { limit: 3, used: 0, remaining: 3 },
  freeApiConversions: { limit: 3, used: 1, remaining: 2 },
  webCredits: { available: 0 },
  apiCredits: { available: 2, granted: 0 },
  webPro: {
    active: false,
    status: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  },
  apiStarter: {
    plan: "api_starter",
    active: true,
    status: "active",
    limit: 500,
    used: 0,
    remaining: 500,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    cancelAtPeriodEnd: false,
  },
  customerPortalAvailable: false,
};

export async function withFixture(userAgent, execute) {
  const temporary = await mkdtemp(join(tmpdir(), "vectali-sdk-"));
  const input = join(temporary, "sticker.png");
  const artifacts = join(temporary, "client-temp");
  await mkdir(artifacts);
  await writeFile(input, image);
  const counts = new Map(),
    errors = [];
  let trapRequests = 0,
    conversions = 0;
  const trap = createServer((req, res) => {
    trapRequests++;
    res.end("redirect leaked");
  });
  trap.listen(0, "127.0.0.1");
  await once(trap, "listening");
  const server = createServer(async (req, res) => {
    try {
      const key = `${req.method} ${req.url} ${req.headers.authorization ?? ""}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      assert.equal(req.headers.cookie, undefined, "Client retained a cookie");
      assert.equal(req.headers["user-agent"], userAgent);
      res.setHeader("Set-Cookie", "fixture=must-not-return; Path=/");
      res.setHeader("X-Vectali-Request-Id", "fixture-request");
      const json = (status, body) => {
        res.writeHead(status, { "Content-Type": "application/json" });
        res.end(JSON.stringify(body));
      };
      if (req.url === "/health") {
        assert.equal(
          req.headers.authorization,
          undefined,
          "Health sent credentials",
        );
        assert.equal(req.method, "GET");
        return json(200, { ok: true });
      }
      if (req.headers.authorization === "Bearer test-revoked")
        return json(401, { error: "Revoked", code: "UNAUTHORIZED" });
      if (req.headers.authorization === "Bearer test-rate-limit") {
        res.setHeader("Retry-After", "20");
        return json(429, { error: "Limited", code: "RATE_LIMITED" });
      }
      if (req.headers.authorization === "Bearer test-redirect") {
        res.writeHead(302, {
          Location: `http://127.0.0.1:${trap.address().port}/leak`,
        });
        return res.end();
      }
      assert.equal(req.headers.authorization, "Bearer test-valid");
      if (req.url === "/api/v1/billing") return json(200, billing);
      if (req.url === "/api/v1/vectorize") {
        assert.equal(req.method, "POST");
        assert.equal(req.headers["idempotency-key"], "fixture-idempotency-001");
        assert.match(
          req.headers["content-type"],
          /^multipart\/form-data;.*boundary=/,
        );
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const body = Buffer.concat(chunks);
        assert.ok(body.includes(image), "multipart altered image bytes");
        assert.match(
          body.toString("latin1"),
          /name="?image"?; filename="?sticker\.png"?/,
        );
        const form = await new Response(body, {
          headers: { "Content-Type": req.headers["content-type"] },
        }).formData();
        const options = Object.fromEntries(
          [...form].filter(([name]) => name !== "image"),
        );
        assert.deepEqual(
          options,
          conversions === 0
            ? {}
            : {
                ...(conversions === 1
                  ? {
                      remove_background: "graphic",
                      geometric_snap: "cad",
                      remove_checkerboard: "false",
                    }
                  : { geometry_snap: "standard", remove_checkerboard: "true" }),
                enhance: "clean2x",
                palette: "#1A2B3C,#FF5500",
                store: conversions === 1 ? "true" : "false",
              },
        );
        conversions++;
        return json(200, {
          svg: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          format: "svg",
          conversion_id: id,
          processing_ms: 2,
          paths: 1,
          optimized_bytes: 41,
          allowance_used_this_call: conversions === 1 ? 1 : 0,
          reused_result: conversions > 1,
          background_path: "deterministic_solid",
          enhance_path: "clean2x",
          checkerboard_detected: false,
          ...(conversions === 3 ? { stored: false } : {}),
        });
      }
      assert.match(
        req.url,
        new RegExp(`^/api/v1/files/${id}/(svg|pdf|eps|dxf)$`),
      );
      const format = req.url.split("/").at(-1);
      const mediaTypes = {
        svg: "image/svg+xml",
        pdf: "application/pdf",
        eps: "application/postscript",
        dxf: "image/vnd.dxf",
      };
      res.writeHead(200, { "Content-Type": mediaTypes[format] });
      res.end(binary);
    } catch (error) {
      errors.push(error);
      res.writeHead(500);
      res.end("Fixture assertion failed");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    try {
      await execute({
        VECTALI_TEST_ORIGIN: `http://127.0.0.1:${server.address().port}`,
        VECTALI_TEST_IMAGE: input,
        VECTALI_TEST_TEMP: artifacts,
        TMPDIR: artifacts,
        TMP: artifacts,
        TEMP: artifacts,
        DOTNET_EnableDiagnostics: "0",
      });
    } catch (error) {
      if (errors.length)
        throw new AggregateError([error, ...errors], "SDK/HTTP fixture failed");
      throw error;
    }
    assert.deepEqual(errors, []);
    assert.equal(trapRequests, 0, "Client followed an authentication redirect");
    assert.equal(conversions, 3);
    assert.deepEqual(
      await readdir(artifacts),
      [],
      "Facade leaked temporary files or directories",
    );
    assert.equal(
      [...counts.values()].reduce((a, b) => a + b, 0),
      14,
      "Unexpected retries or missing operations",
    );
    for (const token of ["test-revoked", "test-rate-limit", "test-redirect"])
      assert.equal(
        counts.get(`GET /api/v1/billing Bearer ${token}`),
        1,
        "Unexpected retry",
      );
    console.log(
      "Verified facade options, omitted defaults, false storage, response fields, paths/bytes/streams, replay, four binary formats, error diagnostics, no cookies/redirects/retries and zero temporary files.",
    );
  } finally {
    server.closeAllConnections();
    trap.closeAllConnections();
    await Promise.all([
      new Promise((r) => server.close(r)),
      new Promise((r) => trap.close(r)),
    ]);
    await rm(temporary, { recursive: true, force: true });
  }
}
