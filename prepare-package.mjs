import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { updatePackageMetadata } from "./package-metadata.mjs";
import { logoBanner } from "./readmes.mjs";
import { tagVersion, targets } from "./release-lib.mjs";

const [target, tag, directory] = process.argv.slice(2);
assert.ok(Object.hasOwn(targets, target));
assert.equal(process.env.GITHUB_REPOSITORY, `vectali/${targets[target]}`);
const version = tagVersion(tag, "v");
const provenance = JSON.parse(await readFile(resolve(directory, "provenance.json"), "utf8"));
assert.equal(provenance.release_version, version, "Tag and bundle version differ");

// Package earlier tags with the same metadata as newly generated sources.
const readme = resolve(directory, "README.md");
const body = await readFile(readme, "utf8");
if (!body.startsWith(logoBanner)) await writeFile(readme, `${logoBanner}\n${body}`);
await updatePackageMetadata(target, directory, version);

if (target === "java") {
  const pom = resolve(directory, "pom.xml");
  const profiles = await readFile(new URL("./templates/java-central-profile.xml", import.meta.url), "utf8");
  const source = await readFile(pom, "utf8");
  assert.ok(source.includes("    </profiles>"), "Expected Maven profiles");
  await writeFile(pom, source.replace("    </profiles>", `${profiles}    </profiles>`));
}
