import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const id = "123e4567-e89b-42d3-a456-426614174000";

function run(args, env = {}, entry = "dist/cli.js") {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entry, ...args], {
      env: { ...process.env, VECTALI_API_KEY: "test-only", ...env },
    });

    let stdout = "",
      stderr = "";

    child.stdout.on("data", (v) => (stdout += v));
    child.stderr.on("data", (v) => (stderr += v));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

test("the CLI prints help when invoked through its bin symlink", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "vectali-cli-bin-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bin = join(dir, "vectali");
  await symlink(resolve("dist/cli.js"), bin);
  const help = await run(["--help"], { VECTALI_API_KEY: "" }, bin);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /vectali convert/);
});

test("CLI help, missing key, upload, download, binary and file protection", async (t) => {
  let calls = 0;

  const server = createServer(async (req, res) => {
    calls++;
    assert.equal(
      req.headers.authorization,
      req.url === "/health" ? undefined : "Bearer test-only",
    );

    if (req.url === "/health") {
      res.setHeader("Content-Type", "application/json");
      res.end('{"ok":true}');

      return;
    }

    if (req.url === "/api/v1/vectorize") {
      assert.match(
        req.headers["idempotency-key"],
        /^(request-cli-123|[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/,
      );
      const chunks = [];

      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks);
      assert.ok(body.includes(Buffer.from([0, 127, 255])));
      const form = await new Response(body, {
        headers: { "Content-Type": req.headers["content-type"] },
      }).formData();
      assert.deepEqual(
        Object.fromEntries([...form].filter(([name]) => name !== "image")),
        req.headers["idempotency-key"] === "request-cli-123"
          ? {
              remove_background: "graphic",
              enhance: "clean2x",
              palette: "#1A2B3C,#FF5500",
              geometric_snap: "cad",
              store: "false",
            }
          : {},
      );
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          conversion_id: id,
          svg: "<svg/>",
          format: "svg",
          paths: 1,
          processing_ms: 2,
          optimized_bytes: 6,
          allowance_used_this_call: 1,
          background_path: "deterministic_solid",
          enhance_path: "clean2x",
          checkerboard_detected: false,
          stored: false,
        }),
      );

      return;
    }

    assert.equal(req.url, `/api/v1/files/${id}/pdf`);
    res.setHeader("Content-Type", "application/pdf");
    res.end(Buffer.from([37, 80, 68, 70, 0, 128, 255]));
  });

  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const env = { VECTALI_BASE_URL: `http://127.0.0.1:${server.address().port}` };
  const dir = await mkdtemp(join(tmpdir(), "vectali-cli-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  assert.equal((await run(["--help"])).code, 0);
  assert.equal((await run(["allowance"], { VECTALI_API_KEY: "" })).code, 1);
  assert.equal(
    (await run(["health"], { ...env, VECTALI_API_KEY: "" })).code,
    0,
  );

  const input = join(dir, "sticker.png"),
    svg = join(dir, "result.svg"),
    pdf = join(dir, "result.pdf");

  await writeFile(input, Buffer.from([0, 127, 255]));

  const converted = await run(
    [
      "convert",
      input,
      "--idempotency-key",
      "request-cli-123",
      "--remove-background",
      "graphic",
      "--enhance",
      "clean2x",
      "--palette",
      "#1A2B3C,#FF5500",
      "--geometric-snap",
      "cad",
      "--no-store",
      "-o",
      svg,
    ],
    env,
  );

  assert.equal(converted.code, 0, converted.stderr);
  assert.equal(JSON.parse(converted.stdout).conversionId, id);
  assert.equal(JSON.parse(converted.stdout).stored, false);
  assert.equal(
    JSON.parse(converted.stdout).backgroundPath,
    "deterministic_solid",
  );
  assert.equal(JSON.parse(converted.stdout).enhancePath, "clean2x");
  assert.equal(await readFile(svg, "utf8"), "<svg/>");
  assert.equal(converted.stderr.includes("test-only"), false);
  assert.equal(
    (await run(["download", id, "--format", "pdf", "-o", pdf], env)).code,
    0,
  );
  assert.deepEqual(
    await readFile(pdf),
    Buffer.from([37, 80, 68, 70, 0, 128, 255]),
  );
  assert.equal(
    (await run(["download", id, "--format", "pdf", "-o", pdf], env)).code,
    1,
  );
  assert.deepEqual(
    await readFile(pdf),
    Buffer.from([37, 80, 68, 70, 0, 128, 255]),
  );

  const repeated = await run(
    [
      "convert",
      input,
      "--idempotency-key",
      "request-cli-123",
      "--remove-background",
      "graphic",
      "--enhance",
      "clean2x",
      "--palette",
      "#1A2B3C,#FF5500",
      "--geometric-snap",
      "cad",
      "--no-store",
      "-o",
      svg,
    ],
    env,
  );

  assert.equal(repeated.code, 1);
  const defaultOutput = await run(["convert", input], env);
  assert.equal(defaultOutput.code, 0, defaultOutput.stderr);
  assert.equal(await readFile(join(dir, "sticker.svg"), "utf8"), "<svg/>");
  assert.equal((await run(["convert", input], env)).code, 1);
  const stdout = await run(["convert", input, "-o", "-"], env);
  assert.equal(stdout.code, 0, stdout.stderr);
  assert.equal(stdout.stdout, "<svg/>");
  assert.ok(stdout.stderr.includes('"conversionId"'));
  assert.equal(
    (
      await run(
        ["convert", input, "-o", join(dir, "missing", "result.svg")],
        env,
      )
    ).code,
    1,
  );
  assert.equal(calls, 5); // Existing output paths fail before spending another API credit.
});
