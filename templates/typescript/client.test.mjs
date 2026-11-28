import test from "node:test";
import assert from "node:assert/strict";
import { createClient, ApiError } from "../dist/index.js";

const id = "123e4567-e89b-42d3-a456-426614174000";

test("multipart bytes, filename, stable idempotency and Forge conversion codec", async () => {
  const calls = [];

  const client = createClient({
    token: "test-only",
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      assert.equal(init.headers.get("Authorization"), "Bearer test-only");
      assert.equal(init.headers.get("Idempotency-Key"), "test-request-123");
      assert.equal(init.headers.get("Content-Type"), null);
      assert.equal(init.redirect, "error");
      const image = init.body.get("image");
      assert.equal(image.name, "sticker.png");
      assert.deepEqual([...new Uint8Array(await image.arrayBuffer())], [0, 127, 255]);

      return Response.json({
        conversion_id: id,
        svg: "<svg/>",
        format: "svg",
        paths: 1,
        processing_ms: 10,
        optimized_bytes: 6,
        allowance_used_this_call: calls.length === 1 ? 1 : 0,
        reused_result: calls.length > 1,
      });
    },
  });

  const input = {
    image: new Blob([new Uint8Array([0, 127, 255])], { type: "image/png" }),
    filename: "sticker.png",
    idempotencyKey: "test-request-123",
  };

  const a = await client.convertImage(input),
    b = await client.convertImage(input);

  assert.equal(a.conversionId, id);
  assert.equal(a.allowanceUsedThisCall, 1);
  assert.equal(b.allowanceUsedThisCall, 0);
  assert.equal(b.reusedResult, true);
  assert.equal(calls.length, 2);
});

test("raw downloads preserve non-UTF8 bytes and validate path input", async () => {
  const bytes = new Uint8Array([37, 80, 68, 70, 0, 128, 255]);

  const client = createClient({
    token: "test-only",
    fetch: async (url, _init) => {
      assert.equal(String(url), `https://api.vectali.com/api/v1/files/${id}/pdf`);

      return new Response(bytes, { headers: { "Content-Type": "application/pdf" } });
    },
  });

  assert.deepEqual(await client.getVector({ conversionId: id, format: "pdf" }), {
    bytes,
    contentType: "application/pdf",
  });
  await assert.rejects(client.getVector({ conversionId: "../billing", format: "svg" }));
});

test("JSON Forge methods, errors, no implicit retries, and cancellation", async () => {
  let count = 0;

  const client = createClient({
    token: "test-only",
    fetch: async (url, init) => {
      count++;

      if (String(url).endsWith("/health")) return Response.json({ ok: true });
      assert.equal(init.redirect, "error");

      return Response.json(
        { error: "Wait before retrying", code: "rate_limited" },
        { status: 429, headers: { "Retry-After": "20", "X-Vectali-Request-Id": "req-test" } },
      );
    },
  });

  assert.deepEqual(await client.health(), { ok: true });
  await assert.rejects(
    client.getAllowance(),
    (e) =>
      e instanceof ApiError && e.status === 429 && e.response.headers.get("Retry-After") === "20",
  );
  await assert.rejects(
    client.convertImage({ image: new Blob(["x"]), idempotencyKey: "test-error-123" }),
    (e) =>
      e instanceof ApiError &&
      e.details.code === "rate_limited" &&
      e.response.headers.get("X-Vectali-Request-Id") === "req-test",
  );
  assert.equal(count, 3);
  const controller = new AbortController();
  controller.abort();

  const cancelled = createClient({
    token: "test-only",
    fetch: async (url, init) => {
      init.signal.throwIfAborted();

      return Response.json({});
    },
  });

  await assert.rejects(
    cancelled.convertImage(
      { image: new Blob(["x"]), idempotencyKey: "test-abort-123" },
      { signal: controller.signal },
    ),
    (e) => e.name === "AbortError",
  );
  assert.throws(() => createClient({ token: "x", baseUrl: "http://unsafe.example" }));
});
