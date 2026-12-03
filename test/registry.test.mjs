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
  const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url)));
  const lock = await readJson("../forge.lock.json");
  const source = await readJson("../fixtures/openapi.json");
  assert.match(source.openapi, /^3\.1\./);
  assert.deepEqual(lock.targets, ["ts", "mcp", "go", "python", "csharp", "php", "ruby", "java"]);
  assert.deepEqual(Object.keys(source.paths).sort(), [
    "/api/v1/billing",
    "/api/v1/files/{conversion_id}/{format}",
    "/api/v1/vectorize",
    "/health",
  ]);
});
