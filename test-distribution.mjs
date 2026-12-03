import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, readFile } from "node:fs/promises";
import { delimiter, resolve } from "node:path";
import { registry } from "./registry.mjs";
import { javaBinary } from "./openapi-generator.mjs";
import { withFixture } from "./verification-fixture.mjs";

function run(program, args, cwd, env = {}) {
  return new Promise((res, rej) => {
    const child = spawn(program, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: "inherit",
    });
    child.on("error", rej);
    child.on("exit", (code) =>
      code === 0 ? res() : rej(new Error(`${program} exited ${code}`)),
    );
  });
}
export async function testDistribution(target, cwd) {
  assert.ok(Object.hasOwn(registry, target), "Unknown SDK target");
  const preset = registry[target].test;
  const exec = (p, a, env) => run(p, a, cwd, env);
  if (preset === "schema") {
    const schema = JSON.parse(await readFile(resolve(cwd, "openapi.json")));
    assert.ok(schema.openapi && schema.paths);
    return;
  }
  if (preset === "node") {
    const manifest = JSON.parse(await readFile(resolve(cwd, "package.json")));
    const lock = JSON.parse(await readFile(resolve(cwd, "package-lock.json")));
    const tsconfig = JSON.parse(await readFile(resolve(cwd, "tsconfig.json")));
    assert.equal(manifest.engines.node, ">=20");
    assert.match(manifest.devDependencies.typescript, /^5\./);
    assert.match(manifest.devDependencies["@types/node"], /^20\./);
    assert.deepEqual(
      lock.packages[""].devDependencies,
      manifest.devDependencies,
    );
    assert.deepEqual(lock.packages[""].engines, manifest.engines);
    assert.equal(tsconfig.compilerOptions.target, "ES2022");
    await exec("npm", ["ci", "--ignore-scripts"]);
    await exec("npm", ["test"]);
    if (manifest.bin) {
      assert.equal(manifest.scripts.prepare, "npm run build");
      for (const entry of Object.values(manifest.bin)) {
        const binary = resolve(cwd, entry);
        const source = resolve(cwd, entry.replace(/^dist\/(.+)\.js$/, "src/$1.ts"));
        for (const file of [source, binary]) {
          await access(file, constants.X_OK);
          assert.match(await readFile(file, "utf8"), /^#!\/usr\/bin\/env node\r?\n/);
        }
      }
    }
    return;
  }
  if (preset === "python") {
    await exec("python3", ["-m", "unittest", "discover", "-s", "tests"]);
    return;
  }
  if (preset === "go") {
    await exec("go", ["test", "-mod=readonly", "./..."]);
    await exec("go", [
      "build",
      "-mod=readonly",
      "-o",
      "bin/verify",
      "./verification",
    ]);
  }
  if (preset === "java")
    await exec(process.env.MAVEN_BIN ?? "mvn", [
      "-B",
      "-ntp",
      "-Dmaven.test.skip=true",
      "compile",
      "org.apache.maven.plugins:maven-dependency-plugin:3.8.1:build-classpath",
      "-Dmdep.outputFile=target/classpath.txt",
    ]);
  if (preset === "csharp") {
    const project = await readFile(
      resolve(cwd, "src/Vectali.Client/Vectali.Client.csproj"),
      "utf8",
    );
    const verification = await readFile(
      resolve(cwd, "verification/Verify.csproj"),
      "utf8",
    );
    assert.ok(project.includes("<TargetFramework>net8.0</TargetFramework>"));
    assert.ok(
      verification.includes("<TargetFramework>net8.0</TargetFramework>"),
    );
    for (const file of [
      "src/Vectali.Client/packages.lock.json",
      "verification/packages.lock.json",
    ]) {
      const lock = JSON.parse(await readFile(resolve(cwd, file)));
      assert.deepEqual(Object.keys(lock.dependencies), ["net8.0"]);
    }
    await exec(process.env.DOTNET_BIN ?? "dotnet", [
      "restore",
      "verification/Verify.csproj",
      "--locked-mode",
    ]);
  }
  if (preset === "csharp")
    await exec(process.env.DOTNET_BIN ?? "dotnet", [
      "build",
      "verification/Verify.csproj",
      "--no-restore",
    ]);
  if (preset === "php")
    await exec("composer", [
      "install",
      "--no-interaction",
      "--no-progress",
      "--no-scripts",
      "--no-plugins",
    ]);
  if (preset === "ruby")
    await exec(process.env.BUNDLE_BIN ?? "bundle", ["install", "--quiet"], {
      BUNDLE_PATH: resolve(cwd, "vendor/bundle"),
      BUNDLE_FROZEN: "true",
    });
  await withFixture(async (env) => {
    if (preset === "go") await exec(resolve(cwd, "bin/verify"), [], env);
    if (preset === "java")
      await exec(
        javaBinary(),
        [
          "-Djava.io.tmpdir=" + env.VECTALI_TEST_TEMP,
          "-cp",
          resolve(cwd, "target/classes") +
            delimiter +
            (
              await readFile(resolve(cwd, "target/classpath.txt"), "utf8")
            ).trim(),
          "verification/Verify.java",
        ],
        env,
      );
    if (preset === "csharp")
      await exec(
        process.env.DOTNET_BIN ?? "dotnet",
        ["exec", "verification/bin/Debug/net8.0/Verify.dll"],
        env,
      );
    if (preset === "php")
      await exec(
        "php",
        [
          "-d",
          "sys_temp_dir=" + env.VECTALI_TEST_TEMP,
          "verification/verify.php",
        ],
        env,
      );
    if (preset === "ruby")
      await exec(
        process.env.BUNDLE_BIN ?? "bundle",
        ["exec", "ruby", "verification/verify.rb"],
        {
          ...env,
          BUNDLE_PATH: resolve(cwd, "vendor/bundle"),
          BUNDLE_FROZEN: "true",
        },
      );
  });
}
