import {
  readFile,
  writeFile,
  mkdir,
  cp,
  rm,
  rename,
  access,
} from "node:fs/promises";
import { resolve } from "node:path";
import { registry } from "./registry.mjs";
import { examples } from "./sdk-examples.mjs";
import { projectSchema } from "./schema-projection.mjs";
import { runOpenApiGenerator } from "./openapi-generator.mjs";

const root = import.meta.dirname;
export async function generateAdditional({ source, output, version, license }) {
  const projection = resolve(output, ".codegen-openapi.json");
  await writeFile(
    projection,
    JSON.stringify(projectSchema(JSON.parse(await readFile(source))), null, 2) +
      "\n",
  );
  for (const [name, target] of Object.entries(registry)) {
    if (target.generator !== "openapi-generator") continue;
    const directory = resolve(output, name);
    const config = JSON.parse(
      await readFile(resolve(root, `config/${name}.json`)),
    );
    const options = {
      ...config,
      hideGenerationTimestamp: true,
      packageVersion: version,
      artifactVersion: version,
      gemVersion: version,
      licenseName: "Apache-2.0",
      licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
      licenseId: "Apache-2.0",
      developerName: "Vectali",
      developerOrganization: "Vectali",
      developerOrganizationUrl: "https://vectali.com",
    };
    const configFile = resolve(output, `.${name}-config.json`);
    await writeFile(configFile, JSON.stringify(options));
    await runOpenApiGenerator([
      "generate",
      "-i",
      projection,
      "-g",
      name,
      "-c",
      configFile,
      "-o",
      directory,
      "--git-user-id",
      "vectali",
      "--git-repo-id",
      target.repository,
      "--global-property",
      "apiTests=false,modelTests=false",
    ]);
    await rm(configFile);
    for (const file of [
      ".github",
      ".gitlab-ci.yml",
      ".travis.yml",
      ".openapi-generator",
      "git_push.sh",
      "gradle",
      "gradlew",
      "gradlew.bat",
      "build.gradle",
      "gradle.properties",
      "settings.gradle",
      "build.sbt",
      "src/main/AndroidManifest.xml",
    ])
      await rm(resolve(directory, file), { recursive: true, force: true });
    await rename(
      resolve(directory, "README.md"),
      resolve(directory, "REFERENCE.md"),
    );
    const reference = resolve(directory, "REFERENCE.md");
    await writeFile(
      reference,
      "> Generated method reference. Registry installation examples are placeholders until separately published; use the source installation in README.md.\n\n" +
        (await readFile(reference, "utf8")),
    );
    await writeFile(resolve(directory, "LICENSE"), license);
    await writeFile(
      resolve(directory, "NOTICE"),
      "Generated with OpenAPI Generator, Copyright OpenAPI-Generator contributors, Apache-2.0.\nVectali configuration and integration tests: Copyright 2026 Vectali, Apache-2.0.\n",
    );
    await writeFile(
      resolve(directory, ".gitignore"),
      "node_modules/\ndist/\n__pycache__/\n*.egg-info/\n.venv/\nvendor/\n.bundle/\ntarget/\n**/bin/\n**/obj/\n",
    );
    const template = resolve(root, `templates/${name}`);
    try {
      await access(template);
      await cp(template, directory, { recursive: true });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
    if (name === "csharp") {
      await writeFile(
        resolve(directory, "src/Vectali.Client/README.md"),
        "# Vectali .NET client\n\nSee [installation and safe configuration](../../README.md) and [generated method reference](../../REFERENCE.md). Generated HTTP operations and models live in this directory.\n",
      );
    }
    if (name === "ruby") {
      const entry = resolve(directory, "lib/vectali.rb");
      await writeFile(
        entry,
        (await readFile(entry, "utf8")) + "\nrequire 'vectali/client'\n",
      );
      const lockfile = resolve(directory, "Gemfile.lock");
      await writeFile(
        lockfile,
        (await readFile(lockfile, "utf8")).replaceAll(
          "vectali (0.2.0)",
          `vectali (${version})`,
        ),
      );
      await writeFile(
        resolve(directory, "Gemfile"),
        "source 'https://rubygems.org'\ngemspec\n",
      );
      const gemspec = resolve(directory, "vectali.gemspec");
      await writeFile(
        gemspec,
        (await readFile(gemspec, "utf8"))
          .replace('https://openapi-generator.tech"', 'https://vectali.com"')
          .replace(/  s.add_development_dependency.*\n/g, "")
          .replace(
            /  s.files.*\n/,
            '  s.files = Dir.glob("{lib,docs}/**/*") + %w[LICENSE NOTICE README.md provenance.json]\n',
          )
          .replace(/  s.test_files.*\n/, ""),
      );
    }
    if (name === "php") {
      const file = resolve(directory, "composer.json"),
        composer = JSON.parse(await readFile(file));
      composer.license = "Apache-2.0";
      composer.homepage = "https://vectali.com";
      composer.authors = [{ name: "Vectali", homepage: "https://vectali.com" }];
      delete composer["require-dev"];
      await writeFile(file, JSON.stringify(composer, null, 2) + "\n");
    }
    await mkdir(resolve(directory, "verification"), { recursive: true });
    await writeFile(
      resolve(directory, "README.md"),
      `# Vectali ${name === "csharp" ? "C# / .NET" : name[0].toUpperCase() + name.slice(1)} SDK

Generated from Vectali's published OpenAPI contract. Upload PNG/JPG/GIF/BMP/WebP artwork and retrieve SVG, PDF, EPS or DXF. [API keys](https://app.vectali.com/api) · [Generated API reference](./REFERENCE.md) · [Generator and release pipeline](https://github.com/vectali/api-tooling).

This GitHub source release is version ${version}. Package registry publication is separate; no Maven Central, NuGet, Packagist or RubyGems listing is claimed. Go uses GitHub version tags.

${examples[name].replaceAll("VERSION", version)}

See the executable example in \`verification/\` and language-specific generated reference for client construction and method signatures. Tests use a local HTTP fixture and spend no real conversion credits.

Every facade exposes health, allowance, multipart conversion and in-memory vector downloads. A successful conversion spends one existing API credit. Downloads do not consume another conversion credit. Free browser exports are separate from API allowance. Limits: 10 MiB, 4,000,000 pixels and 4096 per side.

The facade configures bearer auth, a 260-second timeout, disabled redirects and no cookies. Health is public and sends no bearer token. Keep API keys on your server. There are no automatic conversion retries. Pass a unique Idempotency-Key and reuse both it and the original image bytes after an uncertain failure. Inspect error status, X-Vectali-Request-Id and Retry-After before deciding what to do next. Downloads return in-memory bytes. The facade owns and cleans up internal upload/download files, including on failure; callers never manage temporary files.

Generated files are updated by verified release events. Edit the generator configuration or tests in api-tooling rather than this distribution. Provenance records the contract hash, generator artifact digest, reviewed tooling revision and target configuration.
`,
    );
  }
  await rm(projection);
}
