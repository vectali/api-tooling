import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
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
      assert.deepEqual(
        [...new Uint8Array(await image.arrayBuffer())],
        [0, 127, 255],
      );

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
      assert.equal(
        String(url),
        `https://api.vectali.com/api/v1/files/${id}/pdf`,
      );

      return new Response(bytes, {
        headers: { "Content-Type": "application/pdf" },
      });
    },
  });

  assert.deepEqual(
    await client.getVector({ conversionId: id, format: "pdf" }),
    {
      bytes,
      contentType: "application/pdf",
    },
  );
  await assert.rejects(
    client.getVector({ conversionId: "../billing", format: "svg" }),
  );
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
        {
          status: 429,
          headers: { "Retry-After": "20", "X-Vectali-Request-Id": "req-test" },
        },
      );
    },
  });

  assert.deepEqual(await client.health(), { ok: true });
  await assert.rejects(
    client.getAllowance(),
    (e) =>
      e instanceof ApiError &&
      e.status === 429 &&
      e.response.headers.get("Retry-After") === "20",
  );
  await assert.rejects(
    client.convertImage({
      image: new Blob(["x"]),
      idempotencyKey: "test-error-123",
    }),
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
  assert.throws(() =>
    createClient({ token: "x", baseUrl: "http://unsafe.example" }),
  );
});

test("public health never sends Authorization, even with client/call headers", async () => {
  let calls = 0;
  for (const token of [undefined, "test-only"]) {
    const client = createClient({
      token,
      headers: { Authorization: "Bearer from-options" },
      fetch: async (url, init) => {
        calls++;
        assert.equal(String(url), "https://api.vectali.com/health");
        assert.equal(init.headers.has("Authorization"), false);
        return Response.json({ ok: true });
      },
    });
    assert.deepEqual(
      await client.health(
        {},
        { headers: { authorization: "Bearer from-call" } },
      ),
      { ok: true },
    );
  }
  const client = createClient({
    fetch: async () => {
      throw new Error("must not send");
    },
  });
  await assert.rejects(client.getAllowance(), /token is required/);
  await assert.rejects(
    client.convertImage({ image: new Blob(["x"]) }),
    /token is required/,
  );
  await assert.rejects(
    client.getVector({ conversionId: id, format: "svg" }),
    /token is required/,
  );
  assert.equal(calls, 2);
  assert.doesNotThrow(() => createClient());
});

test("omitted idempotency keys generate UUID v4 values that callers can reuse", async () => {
  const keys = [];
  const client = createClient({
    token: "test-only",
    fetch: async (url, init) => {
      keys.push(init.headers.get("Idempotency-Key"));
      return Response.json({
        conversion_id: id,
        svg: "<svg/>",
        format: "svg",
        paths: 1,
        processing_ms: 2,
        optimized_bytes: 6,
      });
    },
  });
  await client.convertImage({ image: new Blob(["x"]) });
  await client.convertImage({ image: new Blob(["x"]) });
  for (const key of keys)
    assert.match(
      key,
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  assert.notEqual(keys[0], keys[1]);
  await client.convertImage({
    image: new Blob(["x"]),
    idempotencyKey: keys[0],
  });
  assert.equal(keys[2], keys[0]);
  await assert.rejects(
    client.convertImage({ image: new Blob(["x"]), idempotencyKey: "short" }),
  );
  assert.equal(keys.length, 3);
});

test("published types allow tokenless health and conversion without an idempotency key", async (t) => {
  const directory = await mkdtemp(new URL("./types-", import.meta.url));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const source = join(directory, "consumer.mts");
  await writeFile(
    source,
    `
    import { createClient, type ConvertImageRequest } from "../../dist/index.js";
    createClient().health();
    createClient({}).health();
    const request: ConvertImageRequest = { image: new Blob(["x"]) };
    createClient({ token: "test-only" }).convertImage(request);
    createClient({ token: "test-only" }).convertImage({ ...request, idempotencyKey: "retry-key-123" });
  `,
  );
  const result = spawnSync(
    process.execPath,
    [
      fileURLToPath(
        new URL("../node_modules/typescript/bin/tsc", import.meta.url),
      ),
      "--noEmit",
      "--strict",
      "--skipLibCheck",
      "--target",
      "ES2022",
      "--module",
      "NodeNext",
      source,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stdout + result.stderr);
});
