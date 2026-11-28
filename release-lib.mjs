import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";

export const targets = Object.freeze({
  openapi: "openapi",
  typescript: "vectali-typescript",
  python: "vectali-python",
  cli: "vectali-cli",
  mcp: "vectali-mcp",
});
export const sha256 = (bytes) =>
  createHash("sha256").update(bytes).digest("hex");
export function version(value) {
  assert.match(
    value,
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/,
    "Expected a stable release version",
  );
  return value;
}
export function tagVersion(tag, prefix) {
  assert.equal(tag.startsWith(prefix), true, "Unexpected release tag");
  return version(tag.slice(prefix.length));
}
export function contractManifest(value, schema, revision) {
  assert.equal(value.format, 1);
  version(value.version);
  assert.match(value.source_commit, /^[0-9a-f]{40}$/);
  assert.match(value.generator_revision, /^[0-9a-f]{40}$/);
  assert.equal(
    value.generator_revision,
    revision,
    "Contract requires another pinned generator revision",
  );
  assert.equal(
    value.schema_sha256,
    sha256(schema),
    "Contract asset digest mismatch",
  );
  assert.equal(value.schema_version, JSON.parse(schema).info.version);
  return value;
}
export function bundleManifest(value, target, revision, tag) {
  assert.equal(value.format, 1);
  assert.equal(value.version, tagVersion(tag, "clients-v"));
  assert.equal(
    value.generator_revision,
    revision,
    "Bundle requires another pinned generator revision",
  );
  assert.match(value.schema_sha256, /^[0-9a-f]{64}$/);
  assert.equal(Object.hasOwn(targets, target), true, "Unexpected distribution");
  assert.equal(value.assets[target].name, `${target}.tar.gz`);
  assert.match(value.assets[target].sha256, /^[0-9a-f]{64}$/);
  return value.assets[target];
}
export function assertUpgrade(previous, next) {
  version(next);
  if (!previous) return;
  version(previous);
  const a = previous.split(".").map(Number),
    b = next.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    if (b[i] > a[i]) return;
    if (b[i] < a[i])
      throw new Error(`Refusing downgrade from ${previous} to ${next}`);
  }
}

export function assertDeployedSchema(local, deployed) {
  assert.equal(
    isDeepStrictEqual(JSON.parse(local), JSON.parse(deployed)),
    true,
    "Deploy the API contract before publishing clients",
  );
}
