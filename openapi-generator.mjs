import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = import.meta.dirname;
export const generatorLock = JSON.parse(
  await readFile(resolve(root, "openapi-generator.lock.json")),
);
export const jar = resolve(
  root,
  `.cache/openapi-generator/${generatorLock.version}.jar`,
);
export async function installOpenApiGenerator() {
  await mkdir(resolve(jar, ".."), { recursive: true });
  try {
    await access(jar);
  } catch {
    const response = await fetch(generatorLock.url, { redirect: "follow" });
    assert.equal(
      response.ok,
      true,
      `Generator download returned ${response.status}`,
    );
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      generatorLock.sha256,
      "Generator digest mismatch",
    );
    await writeFile(jar, bytes);
  }
  await verifyOpenApiGenerator();
  return jar;
}
export async function verifyOpenApiGenerator() {
  assert.equal(
    createHash("sha256")
      .update(await readFile(jar))
      .digest("hex"),
    generatorLock.sha256,
    "Generator digest mismatch",
  );
}
export function javaBinary() {
  const candidates = process.env.JAVA_BIN
    ? [process.env.JAVA_BIN]
    : ["java", "/opt/homebrew/opt/openjdk/bin/java"];
  for (const candidate of candidates) {
    try {
      execFileSync(candidate, ["-version"], { stdio: "pipe" });
      return candidate;
    } catch {
      /* Try the existing Homebrew runtime on macOS. */
    }
  }
  throw new Error(
    "Install Java 21+ or set JAVA_BIN before generating the additional SDKs.",
  );
}
export async function runOpenApiGenerator(args) {
  await verifyOpenApiGenerator();
  execFileSync(javaBinary(), ["-jar", jar, ...args], { stdio: "inherit" });
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  await installOpenApiGenerator();
  console.log(`Verified OpenAPI Generator ${generatorLock.version}.`);
}
