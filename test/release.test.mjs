import assert from "node:assert/strict";
import test from "node:test";
import {
  mkdtemp,
  writeFile,
  readFile,
  rm,
  mkdir,
  access,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { syncDistribution } from "../distribution.mjs";
import {
  version,
  tagVersion,
  sha256,
  contractManifest,
  bundleManifest,
  assertUpgrade,
  assertDeployedSchema,
} from "../release-lib.mjs";
const revision = "a".repeat(40);
const schema = JSON.stringify({ info: { version: "1.0.0" } });
const contract = {
  format: 1,
  version: "0.1.1",
  schema_version: "1.0.0",
  schema_sha256: sha256(schema),
  source_commit: revision,
  generator_revision: revision,
};
test("release input rejects malformed versions, altered bytes and wrong generator pins", () => {
  assert.equal(version("0.1.1"), "0.1.1");
  for (const value of ["v0.1.1", "01.1.1", "../x", "0.1.1;echo bad", "0.1.1\n"])
    assert.throws(() => version(value));
  assert.throws(() => tagVersion("other-v0.1.1", "api-v"));
  assert.deepEqual(contractManifest(contract, schema, revision), contract);
  assert.throws(
    () => contractManifest(contract, schema + " ", revision),
    /digest/,
  );
  assert.throws(
    () => contractManifest(contract, schema, "b".repeat(40)),
    /revision/,
  );
});
test("consumer validates target, release version, archive identity and pin", () => {
  const manifest = {
    ...contract,
    assets: {
      typescript: { name: "typescript.tar.gz", sha256: "0".repeat(64) },
    },
  };
  assert.equal(
    bundleManifest(manifest, "typescript", revision, "clients-v0.1.1").name,
    "typescript.tar.gz",
  );
  assert.throws(() =>
    bundleManifest(manifest, "unknown", revision, "clients-v0.1.1"),
  );
  assert.throws(() =>
    bundleManifest(manifest, "typescript", revision, "clients-v0.1.2"),
  );
  assert.throws(() =>
    bundleManifest(
      {
        ...manifest,
        assets: { typescript: { name: "../archive", sha256: "0".repeat(64) } },
      },
      "typescript",
      revision,
      "clients-v0.1.1",
    ),
  );
  assertUpgrade("0.1.1", "0.1.1");
  assertUpgrade("0.1.1", "0.2.0");
  assert.throws(() => assertUpgrade("0.2.0", "0.1.1"), /downgrade/);
});
test("archives are reproducible, omit workflows and reject unsafe entries", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vectali-archive-test-"));
  const script = resolve(import.meta.dirname, "../archive.py");
  try {
    await mkdir(join(dir, "source"));
    await writeFile(join(dir, "source/file"), Buffer.from([0, 128, 255]), { mode: 0o755 });
    await mkdir(join(dir, "source/src"));
    for (const file of ["cli.ts", "server.ts"])
      await writeFile(join(dir, "source/src", file), "#!/usr/bin/env node\n", { mode: 0o755 });
    await mkdir(join(dir, "source/.github/workflows"), { recursive: true });
    await writeFile(
      join(dir, "source/.github/workflows/receive.yml"),
      "control",
    );
    for (const name of ["target", "bin", "obj", "vendor", ".bundle"]) {
      await mkdir(join(dir, "source", name));
      await writeFile(join(dir, "source", name, "artifact"), "exclude");
    }
    for (const name of ["one", "two"])
      execFileSync("python3", [
        script,
        "pack",
        join(dir, "source"),
        join(dir, name),
      ]);
    assert.deepEqual(
      await readFile(join(dir, "one")),
      await readFile(join(dir, "two")),
    );
    execFileSync("python3", [
      script,
      "unpack",
      join(dir, "one"),
      join(dir, "safe"),
    ]);
    assert.deepEqual(
      await readFile(join(dir, "safe/file")),
      Buffer.from([0, 128, 255]),
    );
    assert.equal((await stat(join(dir, "safe/file"))).mode & 0o111, 0);
    for (const file of ["cli.ts", "server.ts"])
      assert.equal((await stat(join(dir, "safe/src", file))).mode & 0o777, 0o755);
    for (const name of [".github", "target", "bin", "obj", "vendor", ".bundle"])
      await assert.rejects(access(join(dir, "safe", name)));
    for (const kind of ["traversal", "symlink", "git", "workflow"]) {
      execFileSync("python3", [
        "-c",
        `import tarfile,sys,io\np=sys.argv[1]\nwith tarfile.open(p,'w:gz') as t:\n i=tarfile.TarInfo(${JSON.stringify(kind === "traversal" ? "../escape" : kind === "git" ? ".git/config" : kind === "workflow" ? ".github/workflows/update.yml" : "link")})\n ${kind === "symlink" ? "i.type=tarfile.SYMTYPE; i.linkname='../escape'" : "i.size=1"}\n t.addfile(i,io.BytesIO(b'x'))`,
        join(dir, kind),
      ]);
      assert.throws(() =>
        execFileSync(
          "python3",
          [script, "unpack", join(dir, kind), join(dir, "rejected")],
          { stdio: "pipe" },
        ),
      );
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("distribution updates preserve reviewed workflows and remove stale generated files", async () => {
  const dir = await mkdtemp(join(tmpdir(), "vectali-sync-test-"));
  const checkout = join(dir, "checkout"),
    stage = join(dir, "stage");
  try {
    await mkdir(join(checkout, ".github/workflows"), { recursive: true });
    await mkdir(join(stage, ".github/workflows"), { recursive: true });
    await writeFile(
      join(checkout, ".github/workflows/receive.yml"),
      "reviewed",
    );
    await writeFile(join(checkout, "stale"), "old generated file");
    await writeFile(join(stage, "client"), "new client");
    await writeFile(join(stage, ".github/workflows/receive.yml"), "untrusted");
    execFileSync("git", ["init", "-q", checkout]);
    execFileSync("git", ["add", "."], { cwd: checkout });
    await syncDistribution(stage, checkout);
    assert.equal(
      await readFile(join(checkout, ".github/workflows/receive.yml"), "utf8"),
      "reviewed",
    );
    assert.equal(
      await readFile(join(checkout, "client"), "utf8"),
      "new client",
    );
    await assert.rejects(access(join(checkout, "stale")));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("deployed contract comparison ignores JSON formatting but rejects changed schemas", () => {
  const local = JSON.stringify(
    { info: { version: "1.0.0", title: "API" } },
    null,
    2,
  );
  assertDeployedSchema(local, '{"info":{"title":"API","version":"1.0.0"}}');
  assert.throws(
    () =>
      assertDeployedSchema(local, '{"info":{"title":"API","version":"2.0.0"}}'),
    /Deploy/,
  );
});
