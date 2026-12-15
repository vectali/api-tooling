import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdir, readdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { registry } from "./registry.mjs";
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
    assert.deepEqual(manifest.dependencies ?? {}, {});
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
        const source = resolve(
          cwd,
          entry.replace(/^dist\/(.+)\.js$/, "src/$1.ts"),
        );
        for (const file of [source, binary]) {
          await access(file, constants.X_OK);
          assert.match(
            await readFile(file, "utf8"),
            /^#!\/usr\/bin\/env node\r?\n/,
          );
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
      "-buildvcs=false",
      "-mod=readonly",
      "-o",
      "bin/verify",
      "./verification",
    ]);
  }
  if (preset === "java") {
    const source = resolve(cwd, "src/main/java");
    const files = (await readdir(source, { recursive: true }))
      .filter((name) => name.endsWith(".java"))
      .sort()
      .map((name) => resolve(source, name));
    await mkdir(resolve(cwd, "target/classes"), { recursive: true });
    await exec(process.env.JAVAC_BIN ?? "javac", [
      "--release",
      "11",
      "-d",
      "target/classes",
      ...files,
    ]);
  }
  if (preset === "csharp") {
    const project = await readFile(
      resolve(cwd, "src/Vectali.Client/Vectali.Client.csproj"),
      "utf8",
    );
    assert.ok(project.includes("<TargetFramework>net8.0</TargetFramework>"));
    assert.ok(project.includes("<Nullable>enable</Nullable>"));
    assert.doesNotMatch(project, /<PackageReference\b/);
    await exec(process.env.DOTNET_BIN ?? "dotnet", [
      "build",
      "verification/Verify.csproj",
    ]);
  }
  const { release_version: version } = JSON.parse(
    await readFile(resolve(cwd, "provenance.json")),
  );
  if (preset === "php")
    await exec(
      "composer",
      [
        "dump-autoload",
        "--no-interaction",
        "--no-scripts",
        "--no-plugins",
        "--strict-psr",
        "--optimize",
      ],
      { COMPOSER_ROOT_VERSION: version },
    );
  if (preset === "ruby") {
    await mkdir(resolve(cwd, "bin"), { recursive: true });
    await exec("gem", [
      "build",
      "vectali.gemspec",
      "--output",
      "bin/vectali.gem",
    ]);
  }

  const commands = {
    go: [resolve(cwd, "bin/verify")],
    java: [
      process.env.JAVA_BIN ?? "java",
      "-cp",
      "target/classes",
      "verification/Verify.java",
    ],
    csharp: [
      process.env.DOTNET_BIN ?? "dotnet",
      "exec",
      "verification/bin/Debug/net8.0/Verify.dll",
    ],
    php: ["php", "verification/verify.php"],
    ruby: ["ruby", "-w", "-Ilib", "verification/verify.rb"],
  };
  const [command, ...args] = commands[preset];
  await withFixture(
    `vectali-${preset === "csharp" ? "dotnet" : preset}/${version}`,
    (env) => exec(command, args, env),
  );
}
