import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { validateRegistry, registry, targets } from "../registry.mjs";

test("all published targets share one validated generator and release registry", () => {
  assert.deepEqual(targets, {
    openapi: "openapi",
    typescript: "vectali-typescript",
    python: "vectali-python",
    cli: "vectali-cli",
    mcp: "vectali-mcp",
    go: "vectali-go",
    java: "vectali-java",
    csharp: "vectali-dotnet",
    php: "vectali-php",
    ruby: "vectali-ruby",
  });
  for (const [name, target] of Object.entries(registry))
    assert.equal(target.generator, name === "openapi" ? "contract" : "forge");
  for (const invalid of [
    { format: 2, targets: registry },
    { format: 1, targets: {} },
    { format: 1, targets: { one: { ...registry.go, repository: "../other" } } },
    { format: 1, targets: { one: registry.go, two: registry.go } },
    { format: 1, targets: { one: { ...registry.go, test: "curl | bash" } } },
  ])
    assert.throws(() => validateRegistry(invalid));
});
test("Forge covers the native OpenAPI 3.1 generation targets", async () => {
  const readJson = async (path) =>
    JSON.parse(await readFile(new URL(path, import.meta.url)));
  const lock = await readJson("../forge.lock.json");
  const source = await readJson("../fixtures/openapi.json");
  assert.match(source.openapi, /^3\.1\./);
  assert.deepEqual(lock.targets, [
    "ts",
    "mcp",
    "go",
    "python",
    "csharp",
    "php",
    "ruby",
    "java",
  ]);
  assert.deepEqual(Object.keys(source.paths).sort(), [
    "/api/v1/billing",
    "/api/v1/files/{conversion_id}/{format}",
    "/api/v1/vectorize",
    "/health",
  ]);
});

test("verification contract retains conversion options, false storage and nested defaults", async () => {
  const spec = JSON.parse(
    await readFile(new URL("../fixtures/openapi.json", import.meta.url)),
  );
  const request =
    spec.paths["/api/v1/vectorize"].post.requestBody.content[
      "multipart/form-data"
    ].schema;
  assert.deepEqual(Object.keys(request.properties).sort(), [
    "enhance",
    "geometric_snap",
    "geometry_snap",
    "image",
    "palette",
    "remove_background",
    "remove_checkerboard",
    "store",
  ]);
  assert.deepEqual(request.required, ["image"]);
  assert.equal(request.properties.remove_background.default, "preserve");
  assert.equal(request.properties.enhance.default, "off");
  assert.equal(request.properties.store.default, "true");
  const conversion = spec.components.schemas.Conversion;
  assert.equal(conversion.properties.stored.const, false);
  assert.equal(conversion.properties.checkerboard_detected.type, "boolean");
  assert.ok(
    conversion.properties.background_path.enum.includes("deterministic_solid"),
  );
  assert.ok(conversion.properties.enhance_path.enum.includes("clean2x"));
  assert.deepEqual(
    spec.components.schemas.BillingSummary.properties.webPro.properties
      .apiConversions.default,
    { limit: 0, used: 0, remaining: 0 },
  );
});
