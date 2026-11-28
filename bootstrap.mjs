import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { targets } from "./release-lib.mjs";

const option = (name) => {
  const index = process.argv.indexOf(name);
  assert.ok(index !== -1 && process.argv[index + 1], `${name} is required`);
  return process.argv[index + 1];
};
const target = option("--target");
assert.ok(Object.hasOwn(targets, target), "Unexpected distribution");
const directory = resolve(option("--directory"));
const git = (args, cwd = import.meta.dirname) =>
  execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
const revision = git(["rev-parse", "HEAD"]);
git(["diff", "--quiet", "HEAD", "--"]);
assert.equal(
  git(["status", "--porcelain"], directory),
  "",
  "Review local changes first",
);
assert.match(
  git(["remote", "get-url", "origin"], directory),
  new RegExp(
    `^(https://github\\.com/|git@github\\.com:)vectali/${targets[target]}(?:\\.git)?$`,
  ),
  "Bootstrap only the expected Vectali repository",
);
const workflows = resolve(directory, ".github/workflows");
await mkdir(workflows, { recursive: true });
await writeFile(
  resolve(workflows, "receive.yml"),
  `name: Receive published API tooling
on:
  repository_dispatch:
    types: [tooling.published]
  workflow_dispatch:
    inputs:
      tag:
        description: Verified api-tooling release tag
        required: true
        type: string
permissions:
  contents: write
concurrency:
  group: generated-release
  cancel-in-progress: false
jobs:
  receive:
    uses: vectali/api-tooling/.github/workflows/consume.yml@${revision}
    with:
      tag: \${{ inputs.tag || github.event.client_payload.tag }}
      target: ${target}
      pipeline_revision: ${revision}
`,
);
if (target === "openapi")
  await writeFile(
    resolve(workflows, "schema-published.yml"),
    await readFile(
      resolve(import.meta.dirname, "templates/openapi/schema-published.yml"),
    ),
  );
console.log(
  `Prepared pinned controls for vectali/${targets[target]}. Review, commit and push these workflow changes separately.`,
);
