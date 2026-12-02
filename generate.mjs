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
import { generatorLock } from "./openapi-generator.mjs";
import { generateAdditional } from "./generate-additional.mjs";

const root = import.meta.dirname;
const check = process.argv.includes("--check");
const option = (name, fallback) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : fallback;
const releaseVersion = option("--version", "0.2.0");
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

if (!version.includes(lock.version))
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
  openapi_generator: generatorLock,
  registry_sha256: hash(await readFile(resolve(root, "targets.json"))),
  configurations: Object.fromEntries(
    await Promise.all(
      (await files(resolve(root, "config"))).map(async (file) => [
        relative(root, file),
        hash(await readFile(file)),
      ]),
    ),
  ),
  examples_sha256: hash(await readFile(resolve(root, "sdk-examples.mjs"))),
  schema_projection_sha256: hash(
    await readFile(resolve(root, "schema-projection.mjs")),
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
for (const dir of dirs.filter(
  (name) => registry[name].generator !== "openapi-generator",
)) {
  await mkdir(resolve(output, dir), { recursive: true });
  await put(dir, "LICENSE", license);
  await put(dir, "provenance.json", provenance);
  await put(
    dir,
    ".gitignore",
    "node_modules/\ndist/\n__pycache__/\n*.egg-info/\n.venv/\n",
  );
}

await put("openapi", "openapi.json", await readFile(source, "utf8"));

await put(
  "openapi",
  "REFERENCE.md",
  `# Vectali API reference\n\nGenerated from the public oRPC contract. [Hosted documentation](https://vectali.com/docs/) · [API keys](https://app.vectali.com/api)\n\n${spec.info.description}\n\n${Object.values(
    operations,
  )
    .map(
      (op) =>
        `## ${op.operationId}\n\n\`${op.method.toUpperCase()} ${op.path}\`\n\n${op.description}\n\nResponses: ${Object.keys(op.responses).join(", ")}.\n`,
    )
    .join("\n")}\n`,
);

await put(
  "openapi",
  "README.md",
  "# Vectali OpenAPI\n\nCanonical public contract for the Vectali image-vectorization API.\n\n- [OpenAPI JSON](./openapi.json)\n- [Generated API reference](./REFERENCE.md)\n- [Live specification](https://api.vectali.com/openapi.json)\n- [Generation source](https://github.com/vectali/api-tooling)\n\nAuthentication is a server-side bearer API key from https://app.vectali.com/api. Conversion uses existing paid/granted API credits. Limits: 4 million pixels, 4096 per side, 10 MiB. Free browser exports are separate from API allowance. No purchases are performed by these clients.\n\nDo not edit generated files by hand. See provenance.json for the exact schema and generator inputs.\n",
);

execFileSync(
  forge,
  [
    "generate",
    source,
    "--target",
    "ts",
    "--out",
    resolve(output, "typescript/src/generated"),
  ],
  { stdio: "inherit" },
);

// Forge always includes Temporal helpers, although this contract uses no Temporal
// models. Give those unused helpers module-local types so TS 5 / Node 20 builds
// need neither ESNext declarations nor a runtime polyfill. Stop if that changes.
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
  "// Optional Forge date helpers; unused by this contract. No runtime polyfill required.\n" +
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
const publicRoutes = publicOperations.map((op) => op.path);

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
  name: "@vectali/sdk",
  version: releaseVersion,
  type: "module",
  license: "Apache-2.0",
  description:
    "Vectali API TypeScript client: convert artwork and download SVG/PDF/EPS/DXF.",
  repository: {
    type: "git",
    url: "https://github.com/vectali/vectali-typescript.git",
  },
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

await put(
  "typescript",
  "NOTICE",
  `Includes generated Cloudflare Forge runtime. Copyright Cloudflare, Inc.\nLicensed under Apache-2.0. Source: ${lock.repository}, revision ${lock.revision}.\nVectali wrappers and templates: Copyright 2026 Vectali, Apache-2.0.\n`,
);

await put(
  "typescript",
  "README.md",
  `# Vectali TypeScript SDK\n\nA Forge-generated client with native multipart uploads and byte-preserving vector downloads. Node.js 20+ and TypeScript 5.9+ (ES2022/DOM libraries).\n\nInstall from source until package-registry publication:\n\n\`\`\`sh\ngit clone https://github.com/vectali/vectali-typescript.git\ncd vectali-typescript && npm install && npm test\n\`\`\`\n\n\`\`\`ts\nimport { readFile, writeFile } from "node:fs/promises";\nimport { Vectali } from "./dist/index.js";\nconst client = new Vectali({ apiKey: process.env.VECTALI_API_KEY! });\nconst result = await client.convert(await readFile("logo.png"), { filename: "logo.png" });\nawait writeFile("logo.pdf", (await client.download(result.conversionId, "pdf")).bytes);\n\`\`\`\n\nconvert accepts Blob/File (inferring File.name), Uint8Array or ArrayBuffer plus filename, contentType and idempotencyKey options. health(call?) and getAllowance(call?) accept RequestOptions directly. download(id, format, call?) returns {bytes, contentType}. createClient, convertImage and getVector remain available for existing code. Timeout defaults to 260,000 ms; timeoutMs overrides it. Redirects and cookies are disabled. Uploads support PNG/JPG/GIF/BMP/WebP, 10 MiB, 4 million pixels and 4096 per side. A successful conversion spends one existing API credit; downloads do not. Idempotency keys are optional; omitted keys are UUID v4 values. Supply and reuse both key and image bytes on retries. Create a client without a token to call public health(); public operations never send Authorization. There are no automatic retries. Keep API keys out of browser apps, prompts, Git and logs. Failed responses throw ApiError with status, details and response headers (request ID, Retry-After). RequestOptions supports AbortSignal and onResponse.\n\nThe SDK uses camelCase results (conversionId, allowanceUsedThisCall); JSON wire names use snake_case. Forge generates every HTTP operation, including multipart uploads and binary downloads. Vectali's thin wrapper validates inputs, generates UUID v4 retry keys when omitted and supplies safe defaults. [Generation source and provenance](https://github.com/vectali/api-tooling).\n`,
);

for (const dir of ["cli", "mcp"]) {
  await cp(resolve(output, "typescript/src"), resolve(output, dir, "src/sdk"), {
    recursive: true,
  });
  await put(
    dir,
    "NOTICE",
    await readFile(resolve(output, "typescript/NOTICE"), "utf8"),
  );
  await put(dir, "tsconfig.json", tsConfig);
  const entry = dir === "cli" ? "cli" : "server";
  await cp(
    resolve(root, `templates/${dir}/${entry}.ts`),
    resolve(output, dir, `src/${entry}.ts`),
  );

  const manifest = {
    name: dir === "cli" ? "@vectali/cli" : "@vectali/mcp",
    version: releaseVersion,
    type: "module",
    license: "Apache-2.0",
    description:
      dir === "cli"
        ? "Convert images and download vectors from your terminal."
        : "Local stdio MCP adapter for the Vectali API.",
    repository: {
      type: "git",
      url: `https://github.com/vectali/vectali-${dir}.git`,
    },
    bin: { [dir === "cli" ? "vectali" : "vectali-mcp"]: `dist/${entry}.js` },
    files: ["dist", "LICENSE", "NOTICE", "provenance.json"],
    engines: { node: ">=20" },
    scripts: {
      build: "tsc",
      test: "npm run build && node --test test/*.test.mjs",
    },
    devDependencies: { ...nodeDeps },
  };

  if (dir === "mcp") {
    manifest.dependencies = {
      "@modelcontextprotocol/server": "2.4.0",
      zod: "4.6.7",
    };
    manifest.devDependencies["@modelcontextprotocol/sdk"] = "1.32.1";
    manifest.devDependencies.ajv = "8.20.0";
  }

  await put(dir, "package.json", manifest);
}

execFileSync(
  forge,
  [
    "generate",
    source,
    "--target",
    "mcp",
    "--out",
    resolve(output, "mcp/src/generated"),
  ],
  { stdio: "inherit" },
);

await put(
  "cli",
  "README.md",
  `# Vectali CLI\n\nConvert images and download SVG/PDF/EPS/DXF using existing Vectali API credits. No purchases, no automatic retries. Node.js 20+.\n\n\`\`\`sh\ngit clone https://github.com/vectali/vectali-cli.git\ncd vectali-cli && npm install && npm test\nexport VECTALI_API_KEY=... # set privately; never paste the key into prompts or Git\nnode dist/cli.js allowance\nnode dist/cli.js convert logo.png --idempotency-key your-request-uuid -o logo.svg\nnode dist/cli.js download CONVERSION_UUID --format pdf -o logo.pdf\n\`\`\`\n\nRun \`node dist/cli.js --help\` for options. The request key is printed before upload; reuse it with the same bytes after an uncertain network failure. Convert saves <input-basename>.svg beside the input by default. Use -o - to write only SVG to stdout (metadata goes to stderr). The destination is reserved before upload; existing files are never overwritten. Health works without VECTALI_API_KEY. Limits: 10 MiB, 4 million pixels, 4096 per side. A successful conversion spends one existing API credit; downloads do not. [API keys](https://app.vectali.com/api) · [Generation source](https://github.com/vectali/api-tooling).\n`,
);

await put(
  "mcp",
  "README.md",
  `# Vectali local MCP server\n\nFor local stdio MCP clients using a server-side API key. The hosted OAuth MCP at https://api.vectali.com/mcp remains the recommended connector for ChatGPT, Claude and Grok. This repository does not replace it.\n\nNode.js 20+. Clone, run \`npm install && npm test\`, then configure your client:\n\n\`\`\`json\n{"mcpServers":{"vectali-local":{"command":"node","args":["/absolute/path/vectali-mcp/dist/server.js"],"env":{"VECTALI_API_KEY":"SET_PRIVATELY_IN_YOUR_CLIENT"}}}}\n\`\`\`\n\nForge generates tool metadata for health, getAllowance, convertImage and getVector. Vectali's wrapper handles multipart and binary responses. Tool input schemas are derived from the runtime Zod definitions. convertImage accepts body.image = {content: BASE64, filename?, contentType?} or {path: LOCAL_PATH, filename?, contentType?}. Optional idempotency_key (or legacy headers["idempotency-key"]) defaults to UUID v4; the top-level key takes precedence. Supply and reuse key and bytes on retries. A successful conversion consumes one existing API credit. getVector returns a base64 embedded resource, preserving PDF/binary bytes. Local paths require VECTALI_WORKSPACE_ROOTS, a JSON array of absolute workspace directories (or createServer third argument {workspaceRoots: [...]}); local reads are disabled by default. Relative paths resolve against the first root. Absolute paths must fall within a configured root. Traversal, symlink components, non-regular files and files over 10 MiB are rejected. Only explicitly trusted workspace directories should be configured. The server never fetches arbitrary image URLs, purchases plans or modifies billing. There are no automatic retries.\n\nUpload limits: 10 MiB, 4 million pixels, 4096 per side. Use local paths to avoid putting large base64 images in context. Base64 inputs are limited to 13,981,016 characters and decoded uploads to 10 MiB. Binary outputs can still exceed a host context limit. Keep keys private. [Generation source](https://github.com/vectali/api-tooling).\n`,
);

await put(
  "python",
  "vectali/__init__.py",
  "from ._version import __version__\nfrom .client import Vectali, VectaliError, Conversion, BillingSummary, VectorFormat\n__all__ = ['Vectali', 'VectaliError', 'Conversion', 'BillingSummary', 'VectorFormat']\n",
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
  `# Generated from OpenAPI. DO NOT EDIT.\nROUTES = ${JSON.stringify(routes)}\nLIMITS = ${JSON.stringify(spec["x-vectali-image-limits"])}\nFORMATS = ${JSON.stringify(formats)}\nIDEMPOTENCY_PATTERN = ${JSON.stringify(idempotencyPattern)}\nPUBLIC_ROUTES = ${JSON.stringify(publicRoutes)}\n`,
);

await mkdir(resolve(output, "python/tests"), { recursive: true });

await cp(
  resolve(root, "templates/python/test_client.py"),
  resolve(output, "python/tests/test_client.py"),
);

await put(
  "python",
  "pyproject.toml",
  (
    await readFile(resolve(root, "templates/python/pyproject.toml"), "utf8")
  ).replace('"VERSION"', JSON.stringify(releaseVersion)),
);

await put(
  "python",
  "README.md",
  `# Vectali Python client\n\nPython 3.10+, standard library only at runtime. OpenAPI-derived routes and limits plus a tested Vectali multipart/binary adapter. This is a Vectali template target; Forge does not currently ship a Python generator.\n\nClone this repository, run \`python -m pip install .\` and \`python -m unittest discover -s tests\`. Package-registry publication is separate.\n\n\`\`\`python\nfrom pathlib import Path\nfrom vectali import Vectali\nclient = Vectali(api_key)  # read api_key from your environment\nresult = client.convert_image(Path("logo.png"))\nPath("logo.pdf").write_bytes(client.get_vector(result["conversion_id"], vector_format="pdf"))\n\`\`\`\n\nconvert_image accepts bytes, pathlib.Path (inferring filename/type), or a borrowed binary stream. TypedDict Conversion and BillingSummary keep runtime results as plain dictionaries. The package ships py.typed for mypy/Pyright. get_vector accepts vector_format and the legacy format keyword. Limits: 10 MiB, 4 million pixels, 4096 per side. A successful conversion uses one existing API credit; downloads do not. Idempotency keys are optional and default to UUID v4. Supply and reuse the same key AND bytes after uncertain failures. Vectali().health() works without a token and sends no Authorization header. No automatic retries; HTTP failures raise VectaliError with status, details, request_id and retry_after. Default timeout is 260 seconds. Redirects are refused to protect credentials. Keep keys in environment variables, never source control or browser code. [Generation source](https://github.com/vectali/api-tooling).\n`,
);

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

await generateAdditional({ source, output, version: releaseVersion, license });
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
