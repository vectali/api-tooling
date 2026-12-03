import {
  readFile,
  writeFile,
  mkdir,
  cp,
  rm,
  mkdtemp,
  readdir,
} from "node:fs/promises";
import { resolve, join, relative } from "node:path";
import { tmpdir } from "node:os";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { registry } from "./registry.mjs";
import { generateAdditional } from "./generate-additional.mjs";
import { renderReadme } from "./readmes.mjs";
import { npmMetadata, pythonMetadata } from "./package-metadata.mjs";

const root = import.meta.dirname;
const check = process.argv.includes("--check");
const option = (name, fallback) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : fallback;
const releaseVersion = option("--version", "0.4.0");
if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(releaseVersion))
  throw new Error("Expected a release version");
const sourceManifest = option("--manifest", undefined);
const release = sourceManifest
  ? JSON.parse(await readFile(resolve(sourceManifest), "utf8"))
  : undefined;

const output = check
  ? await mkdtemp(join(tmpdir(), "vectali-generation-"))
  : resolve(option("--out", resolve(root, "generated")));

const lock = JSON.parse(
  await readFile(resolve(root, "forge.lock.json"), "utf8"),
);

const forge =
  process.env.FORGE_BIN ??
  resolve(root, `.cache/forge-${lock.revision}/target/release/forge`);

const forgeSource = resolve(forge, "../../..");

const actualRevision = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: forgeSource,
  encoding: "utf8",
}).trim();

if (actualRevision !== lock.revision)
  throw new Error("Forge source revision mismatch");

execFileSync("git", ["diff", "--quiet", "HEAD", "--"], { cwd: forgeSource });

const version = execFileSync(forge, ["--version"], { encoding: "utf8" }).trim();

if (version !== `forge ${lock.version}`)
  throw new Error(`Forge version mismatch: expected ${lock.version}`);

const source = resolve(
  option("--spec", resolve(root, "fixtures/openapi.json")),
);
const spec = JSON.parse(await readFile(source, "utf8"));

const operations = Object.fromEntries(
  Object.entries(spec.paths).flatMap(([path, item]) =>
    Object.entries(item)
      .filter(([method]) =>
        ["get", "post", "put", "delete", "patch"].includes(method),
      )
      .map(([method, op]) => [op.operationId, { path, method, ...op }]),
  ),
);

if (
  Object.keys(operations).sort().join() !==
  ["convertImage", "getAllowance", "getVector", "health"].sort().join()
)
  throw new Error(
    "Review templates for the changed API operations before generation",
  );

const hash = (data) => createHash("sha256").update(data).digest("hex");

async function files(dir) {
  const result = [];

  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (
      [
        "node_modules",
        "dist",
        "__pycache__",
        "target",
        "bin",
        "obj",
        "vendor",
        ".bundle",
      ].includes(entry.name)
    )
      continue;
    const p = join(dir, entry.name);

    if (entry.isDirectory()) result.push(...(await files(p)));
    else result.push(p);
  }

  return result.sort();
}

const templateHashes = Object.fromEntries(
  await Promise.all(
    (await files(resolve(root, "templates"))).map(async (file) => [
      relative(root, file),
      hash(await readFile(file)),
    ]),
  ),
);

const provenance = {
  pipeline_sha256: hash(await readFile(import.meta.filename)),
  license_sha256: hash(await readFile(resolve(root, "LICENSE"))),
  schema_sha256: hash(await readFile(source)),
  forge: lock,
  registry_sha256: hash(await readFile(resolve(root, "targets.json"))),
  examples_sha256: hash(await readFile(resolve(root, "sdk-examples.mjs"))),
  readmes_sha256: hash(await readFile(resolve(root, "readmes.mjs"))),
  package_metadata_sha256: hash(
    await readFile(resolve(root, "package-metadata.mjs")),
  ),
  additional_generator_sha256: hash(
    await readFile(resolve(root, "generate-additional.mjs")),
  ),
  release_version: releaseVersion,
  ...(release ? { release } : {}),
  templates: templateHashes,
};

await rm(output, { recursive: true, force: true });

await mkdir(output, { recursive: true });

const dirs = Object.keys(registry);
const license = await readFile(resolve(root, "LICENSE"), "utf8");

const tsConfig = {
  compilerOptions: {
    target: "ES2022",
    lib: ["ES2022", "DOM", "DOM.Iterable"],
    module: "NodeNext",
    moduleResolution: "NodeNext",
    strict: true,
    skipLibCheck: true,
    declaration: true,
    outDir: "dist",
    rootDir: "src",
    types: ["node"],
  },
  include: ["src/**/*.ts"],
};

const nodeDeps = { typescript: "5.9.3", "@types/node": "20.19.43" };

/* oxlint-disable anti-slop/no-runtime-typeof -- Artifact writer accepts text and structured JSON; this branch chooses their serialization at the output boundary. */
async function put(dir, path, body) {
  const target = resolve(output, dir, path);
  await mkdir(resolve(target, ".."), { recursive: true });
  await writeFile(
    target,
    typeof body === "string"
      ? body.replace(/\n+$/, "\n")
      : JSON.stringify(body, null, 2) + "\n",
  );
}

/* oxlint-enable anti-slop/no-runtime-typeof */
const notice = `Includes generated Cloudflare Forge runtime. Copyright Cloudflare, Inc.
Licensed under Apache-2.0. Source: ${lock.repository}, revision ${lock.revision}.
Vectali wrappers and templates: Copyright 2026 Vectali, Apache-2.0.
`;

for (const dir of dirs) {
  await mkdir(resolve(output, dir), { recursive: true });
  await put(dir, "LICENSE", license);
  if (registry[dir].generator === "forge") await put(dir, "NOTICE", notice);
  await put(
    dir,
    ".gitignore",
    "node_modules/\ndist/\n__pycache__/\n*.egg-info/\n.venv/\n/vendor/\n/target/\n**/bin/\n**/obj/\n/*.gem\n",
  );
}

await put("openapi", "openapi.json", await readFile(source, "utf8"));

await put(
  "openapi",
  "REFERENCE.md",
  `# Vectali API reference\n\n[Hosted documentation](https://vectali.com/docs/) · [API keys](https://app.vectali.com/api)\n\n${spec.info.description}\n\n${Object.values(
    operations,
  )
    .map(
      (op) =>
        `## ${op.operationId}\n\n\`${op.method.toUpperCase()} ${op.path}\`\n\n${op.description}\n\nResponses: ${Object.keys(op.responses).join(", ")}.\n`,
    )
    .join("\n")}\n`,
);

await put("openapi", "README.md", renderReadme("openapi", releaseVersion));

function generate(target, directory, ...options) {
  if (!lock.targets.includes(target)) throw new Error(`Forge target not pinned: ${target}`);
  execFileSync(
    forge,
    ["generate", "--input", source, "--target", target, "--out", resolve(output, directory), ...options],
    { stdio: "inherit" },
  );
}

generate("ts", "typescript/src/generated");

// Ensure models remain compatible with Node 20 before typing unused date helpers.
const generatedModels = await readFile(
  resolve(output, "typescript/src/generated/models.ts"),
  "utf8",
);
if (generatedModels.includes("Temporal."))
  throw new Error(
    "Review Node 20 compatibility: this contract now uses Temporal models",
  );
const codecPath = resolve(output, "typescript/src/generated/_/codec.ts");
await writeFile(
  codecPath,
  "declare const Temporal: { Instant: { from(value: string): unknown }; PlainDate: { from(value: string): unknown } };\n" +
    (await readFile(codecPath, "utf8")),
);

await cp(
  resolve(root, "templates/typescript/index.ts"),
  resolve(output, "typescript/src/index.ts"),
);

const publicOperations = Object.values(operations)
  .filter((op) => (op.security ?? spec.security ?? []).length === 0)
  .map((op) => ({ path: op.path, method: op.method.toUpperCase() }));

const routes = Object.fromEntries(
  Object.entries(operations).map(([id, op]) => [id, op.path]),
);
const formats = operations.getVector.parameters.find((p) => p.name === "format")
  .schema.enum;

const idempotencyPattern = operations.convertImage.parameters.find(
  (p) => p.name === "Idempotency-Key",
).schema.pattern;

await put(
  "typescript",
  "src/contract.ts",
  `// Generated from OpenAPI. DO NOT EDIT.\nexport const routes = ${JSON.stringify(routes, null, 2)} as const;\nexport const publicOperations = ${JSON.stringify(publicOperations)} as const;\nexport const version = ${JSON.stringify(releaseVersion)};\nexport const limits = ${JSON.stringify(spec["x-vectali-image-limits"])} as const;\nexport const formats = ${JSON.stringify(formats)} as const;\nexport const idempotencyPattern = ${JSON.stringify(idempotencyPattern)};\n`,
);

await put("typescript", "tsconfig.json", tsConfig);

await put("typescript", "package.json", {
  ...npmMetadata("typescript"),
  version: releaseVersion,
  type: "module",
  description:
    "Vectali API TypeScript client: convert artwork and download SVG/PDF/EPS/DXF.",
  exports: "./dist/index.js",
  types: "./dist/index.d.ts",
  files: ["dist", "LICENSE", "NOTICE", "provenance.json"],
  engines: { node: ">=20" },
  scripts: {
    build: "tsc",
    test: "npm run build && node --test test/*.test.mjs",
  },
  devDependencies: nodeDeps,
});

await cp(
  resolve(root, "templates/typescript/client.test.mjs"),
  resolve(output, "typescript/test/client.test.mjs"),
  { recursive: true },
).catch(async () => {
  await mkdir(resolve(output, "typescript/test"), { recursive: true });
  await cp(
    resolve(root, "templates/typescript/client.test.mjs"),
    resolve(output, "typescript/test/client.test.mjs"),
  );
});

await put("typescript", "README.md", renderReadme("typescript", releaseVersion));

for (const dir of ["cli", "mcp"]) {
  await cp(resolve(output, "typescript/src"), resolve(output, dir, "src/sdk"), {
    recursive: true,
  });
  await put(dir, "tsconfig.json", tsConfig);
  const entry = dir === "cli" ? "cli" : "server";
  await cp(
    resolve(root, `templates/${dir}/${entry}.ts`),
    resolve(output, dir, `src/${entry}.ts`),
  );

  const manifest = {
    ...npmMetadata(dir),
    version: releaseVersion,
    type: "module",
    description:
      dir === "cli"
        ? "Convert images and download vectors from your terminal."
        : "Local stdio MCP adapter for the Vectali API.",
    bin: { [dir === "cli" ? "vectali" : "vectali-mcp"]: `dist/${entry}.js` },
    files: ["dist", "LICENSE", "NOTICE", "provenance.json"],
    engines: { node: ">=20" },
    scripts: {
      build: `tsc && node -e "require('node:fs').chmodSync('dist/${entry}.js', 0o755)"`,
      prepare: "npm run build",
      test: "npm run build && node --test test/*.test.mjs",
    },
    devDependencies: { ...nodeDeps },
  };

  if (dir === "mcp") {
    manifest.devDependencies["@modelcontextprotocol/sdk"] = "1.32.1";
    manifest.devDependencies.ajv = "8.20.0";
  }

  await put(dir, "package.json", manifest);
}

for (const filename of ["input.ts", "stdio.ts"])
  await cp(resolve(root, "templates/mcp", filename), resolve(output, "mcp/src", filename));

generate("mcp", "mcp/src/generated");

// The catalog uses Forge schemas and metadata. The local adapter handles stdio
// and calls its Forge TypeScript client, so the generic server registration is unused.
const toolRuntime = resolve(output, "mcp/src/generated/_/tool.ts");
const toolSource = await readFile(toolRuntime, "utf8");
const registration = toolSource.indexOf("/** How {@link registerTools} calls the API.");
if (registration < 0) throw new Error("Review Forge MCP catalog imports");
await writeFile(toolRuntime, toolSource.slice(0, registration)
  .replace(/import \{[\s\S]*?\} from '@modelcontextprotocol\/server';/, "export type JSONObject = Record<string, unknown>;")
  .replace("Readonly<NonNullable<CallToolRequestParams['arguments']>>", "Readonly<JSONObject>")
  .replace("export interface Tool extends Readonly<McpTool> {", `export interface Tool {
  readonly name: string;
  readonly title?: string;
  readonly description?: string;
  readonly inputSchema: JSONObject;
  readonly outputSchema?: JSONObject;
  readonly annotations?: JSONObject;`));
const outputSchemas = resolve(output, "mcp/src/generated/outputs.ts");
await writeFile(outputSchemas, (await readFile(outputSchemas, "utf8"))
  .replace("'@modelcontextprotocol/server'", '"./_/tool.js"')
  .replace('"@modelcontextprotocol/server"', '"./_/tool.js"'));
const catalog = resolve(output, "mcp/src/generated/index.ts");
await writeFile(catalog, (await readFile(catalog, "utf8")).replace(
  "export { operation, registerTools }",
  "export { operation }",
));

await put("cli", "README.md", renderReadme("cli", releaseVersion));

await put("mcp", "README.md", renderReadme("mcp", releaseVersion));

// Forge 0.4.0 derives its Python distribution and package from the API title.
const pythonOutput = await mkdtemp(join(tmpdir(), "vectali-python-"));
try {
  generate("python", pythonOutput);
  await cp(resolve(pythonOutput, "src/vectali_api"), resolve(output, "python/vectali/_generated"), { recursive: true });
} finally {
  await rm(pythonOutput, { recursive: true, force: true });
}

await put(
  "python",
  "vectali/__init__.py",
  "from ._version import __version__\nfrom .client import Vectali, VectaliError, Conversion, BillingSummary, Health, VectorFormat\n__all__ = ['Vectali', 'VectaliError', 'Conversion', 'BillingSummary', 'Health', 'VectorFormat']\n",
);

await put(
  "python",
  "vectali/_version.py",
  `__version__ = ${JSON.stringify(releaseVersion)}\n`,
);

await cp(
  resolve(root, "templates/python/client.py"),
  resolve(output, "python/vectali/client.py"),
);

await cp(
  resolve(root, "templates/python/py.typed"),
  resolve(output, "python/vectali/py.typed"),
);

await put(
  "python",
  "vectali/_contract.py",
  `# Generated from OpenAPI. DO NOT EDIT.\nLIMITS = ${JSON.stringify(spec["x-vectali-image-limits"])}\nFORMATS = ${JSON.stringify(formats)}\nIDEMPOTENCY_PATTERN = ${JSON.stringify(idempotencyPattern)}\n`,
);

await mkdir(resolve(output, "python/tests"), { recursive: true });

await cp(
  resolve(root, "templates/python/test_client.py"),
  resolve(output, "python/tests/test_client.py"),
);

await put(
  "python",
  "pyproject.toml",
  await pythonMetadata(releaseVersion),
);

await put("python", "README.md", renderReadme("python", releaseVersion));

for (const dir of ["cli", "mcp"]) {
  await mkdir(resolve(output, dir, "test"), { recursive: true });
  await cp(
    resolve(root, `templates/${dir}/integration.test.mjs`),
    resolve(output, dir, "test/integration.test.mjs"),
  );
}

for (const dir of ["typescript", "cli", "mcp"]) {
  await cp(
    resolve(root, `templates/${dir}/package-lock.json`),
    resolve(output, dir, "package-lock.json"),
  );
  const packageLock = JSON.parse(
    await readFile(resolve(output, dir, "package-lock.json"), "utf8"),
  );
  packageLock.version = releaseVersion;
  packageLock.packages[""].version = releaseVersion;
  await put(dir, "package-lock.json", packageLock);
}

await generateAdditional({ generate, output, version: releaseVersion, maxImageBytes: spec["x-vectali-image-limits"].bytes });
for (const dir of dirs)
  await put(dir, "provenance.json", {
    ...provenance,
    target: dir,
    generator: registry[dir].generator,
  });

if (check) {
  const expected = resolve(option("--out", resolve(root, "generated")));

  const actualFiles = await files(output),
    expectedFiles = await files(expected);

  const names = actualFiles.map((f) => relative(output, f));

  if (
    JSON.stringify(names) !==
    JSON.stringify(expectedFiles.map((f) => relative(expected, f)))
  )
    throw new Error("Generated file set is stale");

  for (const name of names)
    if (
      !(await readFile(resolve(output, name))).equals(
        await readFile(resolve(expected, name)),
      )
    )
      throw new Error(`Generated file differs: ${name}`);
  await rm(output, { recursive: true, force: true });
  console.log("All generated outputs match the pinned pipeline.");
} else
  console.log(
    `Generated ${dirs.length} distributions from ${provenance.schema_sha256}.`,
  );
