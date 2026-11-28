import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { validateRegistry, registry, targets } from "../registry.mjs";
import { projectSchema } from "../schema-projection.mjs";

test("all published targets share one validated generator and release registry", () => {
  assert.equal(Object.keys(registry).length, 10);
  assert.deepEqual(
    Object.values(registry).map((t) => t.repository),
    Object.values(targets),
  );
  for (const target of ["go", "java", "csharp", "php", "ruby"])
    assert.equal(registry[target].generator, "openapi-generator");
  for (const invalid of [
    { format: 2, targets: registry },
    { format: 1, targets: {} },
    { format: 1, targets: { one: { ...registry.go, repository: "../other" } } },
    { format: 1, targets: { one: registry.go, two: registry.go } },
    { format: 1, targets: { one: { ...registry.go, test: "curl | bash" } } },
  ])
    assert.throws(() => validateRegistry(invalid));
});
test("generator projection preserves contract constraints without mutating its source", async () => {
  const source = JSON.parse(
    await readFile(new URL("../fixtures/openapi.json", import.meta.url)),
  );
  const original = structuredClone(source),
    projected = projectSchema(source);
  assert.deepEqual(source, original);
  assert.equal(source.openapi, "3.1.1");
  assert.equal(projected.openapi, "3.0.3");
  assert.deepEqual(Object.keys(projected.paths), Object.keys(source.paths));
  const p = projected.components.schemas;
  assert.deepEqual(p.Conversion.properties.allowance_used_this_call, {
    type: "integer",
    enum: [0, 1],
  });
  assert.deepEqual(p.Conversion.properties.format, {
    enum: ["svg"],
    type: "string",
  });
  assert.equal(
    p.BillingSummary.properties.webPro.properties.status.nullable,
    true,
  );
  assert.equal(
    p.BillingSummary.properties.apiStarter.properties.limit.exclusiveMinimum,
    true,
  );
  assert.equal(
    p.BillingSummary.properties.apiStarter.properties.limit.minimum,
    0,
  );
  assert.deepEqual(
    projected.components.securitySchemes,
    source.components.securitySchemes,
  );
  assert.deepEqual(
    projected["x-vectali-image-limits"],
    source["x-vectali-image-limits"],
  );
  assert.throws(
    () => projectSchema({ anyOf: [{ type: "string" }, { type: "number" }] }),
    /unsupported/,
  );
});
