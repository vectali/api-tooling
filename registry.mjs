import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export function validateRegistry(registry) {
  assert.equal(registry.format, 1);
  const repositories = new Set();
  for (const [name, target] of Object.entries(registry.targets)) {
    assert.match(name, /^[a-z][a-z0-9-]*$/);
    assert.match(target.repository, /^[a-z][a-z0-9-]*$/);
    assert.equal(
      repositories.has(target.repository),
      false,
      "Duplicate repository",
    );
    repositories.add(target.repository);
    assert.ok(
      ["contract", "forge", "template", "openapi-generator"].includes(
        target.generator,
      ),
    );
    assert.ok(
      [
        "schema",
        "node",
        "python",
        "go",
        "java",
        "csharp",
        "php",
        "ruby",
      ].includes(target.test),
    );
  }
  assert.ok(repositories.size > 0);
  return Object.freeze(registry.targets);
}

export const registry = validateRegistry(
  JSON.parse(readFileSync(new URL("./targets.json", import.meta.url))),
);
export const targets = Object.freeze(
  Object.fromEntries(
    Object.entries(registry).map(([name, target]) => [name, target.repository]),
  ),
);
