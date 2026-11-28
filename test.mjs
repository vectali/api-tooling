import assert from "node:assert/strict";
import { resolve } from "node:path";
import { registry } from "./registry.mjs";
import { testDistribution } from "./test-distribution.mjs";
const generated =
  process.env.GENERATED_DIR ?? resolve(import.meta.dirname, "generated");
const targets = process.env.TEST_TARGETS?.split(",") ?? Object.keys(registry);
assert.ok(targets.length > 0);
for (const target of targets) {
  console.log(`Testing ${target}`);
  await testDistribution(target, resolve(generated, target));
}
