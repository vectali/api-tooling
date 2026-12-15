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
    import { Vectali, createClient, type ConvertImageRequest, type Conversion, type BillingSummary } from "../../dist/index.js";
    const facade = new Vectali({ apiKey: "test-only", timeoutMs: 260_000 });
    const converted: Promise<Conversion> = facade.convert(new Uint8Array([1]), { filename: "logo.png", contentType: "image/png", removeBackground: "graphic", enhance: "clean2x", palette: ["#1A2B3C", "#FF5500"] as const, geometricSnap: "cad", store: false });
    facade.convert(new ArrayBuffer(1));
    facade.convert(new File(["x"], "logo.png"));
    const allowance: Promise<BillingSummary> = facade.getAllowance({ signal: new AbortController().signal });
    facade.health({ onResponse: response => console.log(response.status) });
    facade.download("123e4567-e89b-42d3-a456-426614174000", "pdf");
    createClient().health();
    createClient({}).health();
    const request: ConvertImageRequest = { image: new Blob(["x"]), removeBackground: "auto", palette: ["#AABBCC"] as const, enhance: "auto", geometricSnap: "standard", store: false };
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

test("Vectali facade accepts native images, forwards call options and preserves aliases", async () => {
  const { Vectali } = await import("../dist/index.js");
  const images = [
    new File(["x"], "native.webp", { type: "image/webp" }),
    new Blob(["x"]),
    new Uint8Array([120]),
    new Uint8Array([120]).buffer,
  ];
  let conversions = 0,
    responses = 0;
  const call = {
    headers: { "X-Call": "forwarded" },
    onResponse() {
      responses++;
    },
  };
  const client = new Vectali({
    apiKey: "test-only",
    fetch: async (url, init) => {
      assert.equal(init.credentials, "omit");
      assert.equal(init.redirect, "error");
      assert.ok(init.signal instanceof AbortSignal);
      assert.equal(init.headers.get("X-Call"), "forwarded");
      if (String(url).endsWith("/health")) {
        assert.equal(init.headers.has("Authorization"), false);
        return Response.json({ ok: true });
      }
      assert.equal(init.headers.get("Authorization"), "Bearer test-only");
      if (String(url).endsWith("/billing"))
        return Response.json({ mode: "test" });
      if (String(url).endsWith("/pdf"))
        return new Response(new Uint8Array([0, 128, 255]));
      const image = init.body.get("image");
      assert.equal(
        image.name,
        conversions++ === 0 ? "native.webp" : "custom.png",
      );
      assert.equal(image.type, conversions === 1 ? "image/webp" : "image/png");
      assert.equal(await image.text(), "x");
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
  for (const [i, image] of images.entries()) {
    const result = await client.convert(
      image,
      i === 0 ? {} : { filename: "custom.png", contentType: "image/png" },
      call,
    );
    assert.equal(result.conversionId, id);
  }
  assert.deepEqual(await client.health(call), { ok: true });
  assert.deepEqual(await client.getAllowance(call), { mode: "test" });
  assert.deepEqual(
    (await client.download(id, "pdf", call)).bytes,
    new Uint8Array([0, 128, 255]),
  );
  assert.equal(responses, 7);
  assert.ok(createClient() instanceof Vectali);
});

test("facade timeout aborts requests and accepts tokenless health", async () => {
  const { Vectali } = await import("../dist/index.js");
  const client = new Vectali({
    timeoutMs: 10,
    fetch: async (_url, init) => {
      assert.equal(init.headers.has("Authorization"), false);
      return new Promise((_resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Timeout did not abort")),
          500,
        );
        init.signal.addEventListener(
          "abort",
          () => {
            clearTimeout(timer);
            reject(init.signal.reason);
          },
          { once: true },
        );
      });
    },
  });
  await assert.rejects(client.health(), (e) => e.name === "TimeoutError");
  assert.throws(() => new Vectali({ timeoutMs: 0 }), /timeoutMs/);
});

test("conversion options preserve omitted defaults, palette forms and explicit false", async () => {
  const expected = [
    {},
    {
      remove_background: "graphic",
      enhance: "clean2x",
      palette: "#1A2B3C,#FF5500",
      geometric_snap: "cad",
      store: "false",
    },
    {
      remove_checkerboard: "false",
      geometry_snap: "standard",
      store: "true",
      palette: "#1A2B3C,#FF5500",
    },
  ];
  let calls = 0;
  const client = createClient({
    token: "test-only",
    fetch: async (_url, init) => {
      assert.deepEqual(
        Object.fromEntries([...init.body].filter(([name]) => name !== "image")),
        expected[calls++],
      );
      return Response.json({
        conversion_id: id,
        svg: "<svg/>",
        format: "svg",
        paths: 1,
        processing_ms: 2,
        optimized_bytes: 6,
        background_path: "deterministic_solid",
        enhance_path: "clean2x",
        checkerboard_detected: false,
        stored: false,
      });
    },
  });
  const basic = await client.convertImage({ image: new Blob(["x"]) });
  assert.equal(basic.backgroundPath, "deterministic_solid");
  assert.equal(basic.enhancePath, "clean2x");
  assert.equal(basic.checkerboardDetected, false);
  assert.equal(basic.stored, false);
  await client.convertImage({
    image: new Blob(["x"]),
    removeBackground: "graphic",
    enhance: "clean2x",
    palette: ["#1A2B3C", "#FF5500"],
    geometricSnap: "cad",
    store: false,
  });
  await client.convert(new Uint8Array([1]), {
    removeCheckerboard: false,
    geometrySnap: "standard",
    store: true,
    palette: "#1A2B3C,#FF5500",
  });
  assert.equal(calls, 3);
});
