import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdir, mkdtemp, cp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import {
  sha256,
  targets,
  version,
  tagVersion,
  contractManifest,
  bundleManifest,
  assertUpgrade,
} from "./release-lib.mjs";

const root = import.meta.dirname;
const run = (program, args, options = {}) =>
  execFileSync(program, args, { encoding: "utf8", ...options });
const gh = (args, options) => run("gh", args, options);
const json = async (file) => JSON.parse(await readFile(file, "utf8"));
const save = (file, data) =>
  writeFile(file, JSON.stringify(data, null, 2) + "\n");
const revision = () => run("git", ["rev-parse", "HEAD"], { cwd: root }).trim();
const option = (name) => {
  const index = process.argv.indexOf(name);
  assert.ok(index !== -1 && process.argv[index + 1], `${name} is required`);
  return process.argv[index + 1];
};
const asset = (repo, tag, name, dir) =>
  gh(["release", "download", tag, "-R", repo, "--pattern", name, "--dir", dir]);

async function publishContract(specFile, releaseVersion, sourceCommit) {
  version(releaseVersion);
  assert.match(sourceCommit, /^[0-9a-f]{40}$/);
  const schema = await readFile(resolve(specFile));
  const schemaVersion = JSON.parse(schema).info.version;
  const live = await fetch("https://api.vectali.com/openapi.json", {
    redirect: "error",
  });
  assert.equal(live.status, 200, "Live API contract is unavailable");
  assert.equal(
    sha256(await live.text()),
    sha256(schema),
    "Deploy the API contract before publishing clients",
  );
  const previous = JSON.parse(
    gh(["api", "repos/vectali/openapi/releases?per_page=100"]),
  );
  for (const entry of previous) {
    if (!entry.draft && !entry.prerelease && entry.tag_name.startsWith("api-v"))
      assertUpgrade(tagVersion(entry.tag_name, "api-v"), releaseVersion);
  }
  const manifest = {
    format: 1,
    version: releaseVersion,
    schema_version: schemaVersion,
    schema_sha256: sha256(schema),
    source_commit: sourceCommit,
    generator_revision: revision(),
  };
  const dir = await mkdtemp(join(tmpdir(), "vectali-contract-"));
  try {
    await writeFile(join(dir, "openapi.json"), schema);
    await save(join(dir, "contract-manifest.json"), manifest);
    await release(
      "vectali/openapi",
      `api-v${releaseVersion}`,
      "main",
      [join(dir, "openapi.json"), join(dir, "contract-manifest.json")],
      "contract-manifest.json",
      `Public API contract exported from the application contract.\n\nSchema version: ${schemaVersion}\nSHA-256: ${manifest.schema_sha256}\nGenerator revision: ${revision()}\n\nPublication triggers generated-client releases. No application source is included.`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function input(tag, resolvePin = false) {
  const expectedVersion = tagVersion(tag, "api-v");
  const dir = resolve(root, ".cache/input");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  asset("vectali/openapi", tag, "contract-manifest.json", dir);
  asset("vectali/openapi", tag, "openapi.json", dir);
  const rawManifest = await json(join(dir, "contract-manifest.json"));
  const manifest = contractManifest(
    rawManifest,
    await readFile(join(dir, "openapi.json")),
    resolvePin ? rawManifest.generator_revision : revision(),
  );
  if (resolvePin)
    run(
      "git",
      [
        "merge-base",
        "--is-ancestor",
        manifest.generator_revision,
        "origin/main",
      ],
      { cwd: root },
    );
  assert.equal(manifest.version, expectedVersion);
  if (process.env.GITHUB_OUTPUT)
    await writeFile(
      process.env.GITHUB_OUTPUT,
      `version=${manifest.version}\ngenerator_revision=${manifest.generator_revision}\n`,
      { flag: "a" },
    );
  console.log(`Verified contract ${tag}, sha256 ${manifest.schema_sha256}`);
}

async function existingRelease(repo, tag) {
  try {
    return JSON.parse(
      gh([
        "release",
        "view",
        tag,
        "-R",
        repo,
        "--json",
        "tagName,isDraft,targetCommitish",
      ]),
    );
  } catch (error) {
    // Confirm absence through the API. Authentication/network errors must not become new releases.
    try {
      gh(["api", `repos/${repo}/releases/tags/${tag}`, "--silent"]);
    } catch (failure) {
      if (String(failure.stderr).includes("HTTP 404")) return undefined;
      throw failure;
    }
    throw error;
  }
}

async function release(repo, tag, commit, files, receipt, notes) {
  const existing = await existingRelease(repo, tag);
  if (existing) {
    assert.equal(existing.isDraft, false, "An incomplete draft needs review");
    const temporary = await mkdtemp(join(tmpdir(), "vectali-receipt-"));
    try {
      asset(repo, tag, receipt, temporary);
      assert.deepEqual(
        await readFile(join(temporary, receipt)),
        await readFile(files.find((file) => file.endsWith("/" + receipt))),
        "Published release differs; use a new version",
      );
    } finally {
      await rm(temporary, { recursive: true, force: true });
    }
    console.log(`Already published ${repo}@${tag}; verified receipt`);
    return;
  }
  gh([
    "release",
    "create",
    tag,
    ...files,
    "-R",
    repo,
    "--target",
    commit,
    "--title",
    tag,
    "--notes",
    notes,
  ]);
}

async function publish() {
  run("git", ["diff", "--quiet", "HEAD", "--"], { cwd: root });
  const source = await json(
    resolve(root, ".cache/input/contract-manifest.json"),
  );
  contractManifest(
    source,
    await readFile(resolve(root, ".cache/input/openapi.json")),
    revision(),
  );
  const dir = resolve(root, ".cache/bundles");
  await mkdir(dir, { recursive: true });
  const manifest = {
    format: 1,
    version: source.version,
    schema_sha256: source.schema_sha256,
    generator_revision: revision(),
    source,
    assets: {},
  };
  for (const target of Object.keys(targets)) {
    const provenance = await json(
      resolve(root, "generated", target, "provenance.json"),
    );
    assert.deepEqual(
      provenance.release,
      source,
      "Generated distribution does not match the published contract",
    );
    assert.equal(provenance.release_version, source.version);
    assert.equal(provenance.schema_sha256, source.schema_sha256);
    const name = `${target}.tar.gz`;
    run("python3", [
      resolve(root, "archive.py"),
      "pack",
      resolve(root, "generated", target),
      join(dir, name),
    ]);
    manifest.assets[target] = {
      name,
      sha256: sha256(await readFile(join(dir, name))),
    };
  }
  const receipt = join(dir, "release-manifest.json");
  await save(receipt, manifest);
  const tag = `clients-v${source.version}`;
  await release(
    "vectali/api-tooling",
    tag,
    revision(),
    [
      receipt,
      ...Object.values(manifest.assets).map((entry) => join(dir, entry.name)),
    ],
    "release-manifest.json",
    `Generated and tested from vectali/openapi@api-v${source.version}.\n\nContract SHA-256: ${source.schema_sha256}\nGenerator commit: ${revision()}\n\nEach bundle is verified and tested again in its receiving repository. npm and PyPI publication remain separate.`,
  );
}

async function dispatch(tag) {
  tagVersion(tag, "clients-v");
  const dir = await mkdtemp(join(tmpdir(), "vectali-dispatch-"));
  try {
    asset("vectali/api-tooling", tag, "release-manifest.json", dir);
    const manifest = await json(join(dir, "release-manifest.json"));
    for (const [target, repo] of Object.entries(targets)) {
      bundleManifest(manifest, target, revision(), tag);
      gh(
        [
          "api",
          "--method",
          "POST",
          `repos/vectali/${repo}/dispatches`,
          "--input",
          "-",
        ],
        {
          input: JSON.stringify({
            event_type: "tooling.published",
            client_payload: { tag },
          }),
        },
      );
      console.log(`Dispatched ${tag} to vectali/${repo}`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

async function receive(tag, target, expectedRevision) {
  assert.equal(
    process.env.GITHUB_REPOSITORY,
    `vectali/${targets[target]}`,
    "Wrong receiving repository",
  );
  const checkout = resolve(
    process.env.DISTRIBUTION_DIR ?? process.env.GITHUB_WORKSPACE,
  );
  assert.equal(
    run("git", ["status", "--porcelain"], { cwd: checkout }).trim(),
    "",
    "Receiving checkout must be clean",
  );
  assert.equal(revision(), expectedRevision, "Receiving code must be pinned");
  const dir = await mkdtemp(join(tmpdir(), "vectali-receive-"));
  try {
    asset("vectali/api-tooling", tag, "release-manifest.json", dir);
    const manifest = await json(join(dir, "release-manifest.json"));
    const publishedRef = JSON.parse(
      gh(["api", `repos/vectali/api-tooling/git/ref/tags/${tag}`]),
    );
    assert.equal(
      publishedRef.object.type,
      "commit",
      "Expected the pipeline's direct release tag",
    );
    const entry = bundleManifest(
      manifest,
      target,
      publishedRef.object.sha,
      tag,
    );
    asset("vectali/api-tooling", tag, entry.name, dir);
    assert.equal(
      sha256(await readFile(join(dir, entry.name))),
      entry.sha256,
      "Bundle digest mismatch",
    );
    const stage = join(dir, "stage");
    run("python3", [
      resolve(root, "archive.py"),
      "unpack",
      join(dir, entry.name),
      stage,
    ]);
    const provenance = await json(join(stage, "provenance.json"));
    assert.equal(provenance.schema_sha256, manifest.schema_sha256);
    assert.deepEqual(provenance.release, manifest.source);
    assert.equal(provenance.release_version, manifest.version);
    const previous = await json(join(checkout, "provenance.json")).catch(
      () => undefined,
    );
    assertUpgrade(previous?.release_version, manifest.version);
    if (previous?.release_version === manifest.version)
      assert.deepEqual(
        previous,
        provenance,
        "Version already contains different generated code",
      );
    if (target === "python") {
      run("python", ["-m", "pip", "install", "--no-deps", "."], {
        cwd: stage,
        stdio: "inherit",
      });
      run("python", ["-m", "unittest", "discover", "-s", "tests"], {
        cwd: stage,
        stdio: "inherit",
      });
    } else if (target !== "openapi") {
      run("npm", ["ci", "--ignore-scripts"], { cwd: stage, stdio: "inherit" });
      run("npm", ["test"], { cwd: stage, stdio: "inherit" });
    } else
      assert.equal(
        sha256(await readFile(join(stage, "openapi.json"))),
        manifest.schema_sha256,
      );
    // These repositories contain generated distributions only. The checkout was verified clean.
    const tracked = run("git", ["ls-files", "-z"], { cwd: checkout })
      .split("\0")
      .filter(Boolean);
    for (const file of tracked) await rm(join(checkout, file), { force: true });
    await cp(stage, checkout, {
      recursive: true,
      filter: (file) =>
        ![
          "node_modules",
          "dist",
          "__pycache__",
          "vectali.egg-info",
          "build",
        ].some((name) => file.split("/").includes(name)),
    });
    run("git", ["config", "user.name", "vectali-release[bot]"], {
      cwd: checkout,
    });
    run("git", ["config", "user.email", "support@vectali.com"], {
      cwd: checkout,
    });
    run("git", ["add", "--all"], { cwd: checkout });
    const dirty = run("git", ["diff", "--cached", "--name-only"], {
      cwd: checkout,
    }).trim();
    if (dirty) {
      run(
        "git",
        ["commit", "-m", `release: generated API tooling ${manifest.version}`],
        { cwd: checkout, stdio: "inherit" },
      );
      run("git", ["push", "origin", "HEAD:main"], {
        cwd: checkout,
        stdio: "inherit",
      });
    }
    const commit = run("git", ["rev-parse", "HEAD"], { cwd: checkout }).trim();
    await release(
      process.env.GITHUB_REPOSITORY,
      `v${manifest.version}`,
      commit,
      [join(stage, "provenance.json")],
      "provenance.json",
      `Verified and tested bundle from https://github.com/vectali/api-tooling/releases/tag/${tag}\n\nBundle SHA-256: ${entry.sha256}\nContract SHA-256: ${manifest.schema_sha256}`,
    );
    console.log(
      `Published ${process.env.GITHUB_REPOSITORY}@v${manifest.version}`,
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  switch (process.argv[2]) {
    case "contract":
      await publishContract(
        option("--spec"),
        option("--version"),
        option("--source-commit"),
      );
      break;
    case "resolve-input":
      await input(option("--tag"), true);
      break;
    case "input":
      await input(option("--tag"));
      break;
    case "publish":
      await publish();
      break;
    case "dispatch":
      await dispatch(option("--tag"));
      break;
    case "receive":
      await receive(option("--tag"), option("--target"), option("--revision"));
      break;
    default:
      throw new Error("Expected input, publish, dispatch or receive");
  }
}
