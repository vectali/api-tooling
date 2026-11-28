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

const root = import.meta.dirname;
const check = process.argv.includes("--check");
const option = (name, fallback) =>
  process.argv.includes(name)
    ? process.argv[process.argv.indexOf(name) + 1]
    : fallback;
const releaseVersion = option("--version", "0.1.1");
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
    if (["node_modules", "dist", "__pycache__"].includes(entry.name)) continue;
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
  release_version: releaseVersion,
  ...(release ? { release } : {}),
  templates: templateHashes,
};

await rm(output, { recursive: true, force: true });

await mkdir(output, { recursive: true });

const dirs = ["openapi", "typescript", "cli", "mcp", "python"];
const license = await readFile(resolve(root, "LICENSE"), "utf8");

const tsConfig = {
  compilerOptions: {
    target: "ESNext",
    lib: ["ESNext", "DOM", "DOM.Iterable"],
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

const nodeDeps = { typescript: "7.0.2", "@types/node": "26.6.5" };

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
for (const dir of dirs) {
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

await cp(
  resolve(root, "templates/typescript/index.ts"),
  resolve(output, "typescript/src/index.ts"),
);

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
  `// Generated from OpenAPI. DO NOT EDIT.\nexport const routes = ${JSON.stringify(routes, null, 2)} as const;\nexport const limits = ${JSON.stringify(spec["x-vectali-image-limits"])} as const;\nexport const formats = ${JSON.stringify(formats)} as const;\nexport const idempotencyPattern = ${JSON.stringify(idempotencyPattern)};\n`,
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
  engines: { node: ">=26" },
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
  `# Vectali TypeScript SDK\n\nA Forge-generated client with native multipart uploads and byte-preserving vector downloads. Node.js 26+ and TypeScript 6+ (ESNext/DOM libraries).\n\nInstall from source until package-registry publication:\n\n\`\`\`sh\ngit clone https://github.com/vectali/vectali-typescript.git\ncd vectali-typescript && npm install && npm test\n\`\`\`\n\n\`\`\`ts\nimport { readFile, writeFile } from "node:fs/promises";\nimport { createClient } from "./dist/index.js";\nconst client = createClient({ token: process.env.VECTALI_API_KEY! });\nconst allowance = await client.getAllowance();\nconst result = await client.convertImage({\n  image: new Blob([await readFile("logo.png")]),\n  filename: "logo.png",\n  idempotencyKey: "your-unique-request-uuid",\n});\nawait writeFile("logo.svg", result.svg);\nconst pdf = await client.getVector({ conversionId: result.conversionId, format: "pdf" });\nawait writeFile("logo.pdf", pdf.bytes);\n\`\`\`\n\nUploads support PNG/JPG/GIF/BMP/WebP, 10 MiB, 4 million pixels and 4096 per side. A successful conversion spends one existing API credit; downloads do not. Reuse both key and image bytes on retries. There are no automatic retries. Keep API keys out of browser apps, prompts, Git and logs. Failed responses throw ApiError with status, details and response headers (request ID, Retry-After). RequestOptions supports AbortSignal and onResponse.\n\nThe SDK uses camelCase results (conversionId, allowanceUsedThisCall); JSON wire names use snake_case. Forge generates every HTTP operation, including multipart uploads and binary downloads. Vectali's thin wrapper validates inputs, requires retry keys and supplies safe defaults. [Generation source and provenance](https://github.com/vectali/api-tooling).\n`,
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
    engines: { node: ">=26" },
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
  `# Vectali CLI\n\nConvert images and download SVG/PDF/EPS/DXF using existing Vectali API credits. No purchases, no automatic retries. Node.js 26+.\n\n\`\`\`sh\ngit clone https://github.com/vectali/vectali-cli.git\ncd vectali-cli && npm install && npm test\nexport VECTALI_API_KEY=... # set privately; never paste the key into prompts or Git\nnode dist/cli.js allowance\nnode dist/cli.js convert logo.png --idempotency-key your-request-uuid -o logo.svg\nnode dist/cli.js download CONVERSION_UUID --format pdf -o logo.pdf\n\`\`\`\n\nRun \`node dist/cli.js --help\` for options. The request key is printed before upload; reuse it with the same bytes after an uncertain network failure. Existing output files are never overwritten. Limits: 10 MiB, 4 million pixels, 4096 per side. A successful conversion spends one existing API credit; downloads do not. [API keys](https://app.vectali.com/api) · [Generation source](https://github.com/vectali/api-tooling).\n`,
);

await put(
  "mcp",
  "README.md",
  `# Vectali local MCP server\n\nFor local stdio MCP clients using a server-side API key. The hosted OAuth MCP at https://api.vectali.com/mcp remains the recommended connector for ChatGPT, Claude and Grok. This repository does not replace it.\n\nNode.js 26+. Clone, run \`npm install && npm test\`, then configure your client:\n\n\`\`\`json\n{"mcpServers":{"vectali-local":{"command":"node","args":["/absolute/path/vectali-mcp/dist/server.js"],"env":{"VECTALI_API_KEY":"SET_PRIVATELY_IN_YOUR_CLIENT"}}}}\n\`\`\`\n\nForge generates tool metadata for health, getAllowance, convertImage and getVector. Vectali's wrapper handles multipart and binary responses. convertImage accepts body.image = {content: BASE64, filename, contentType} and requires headers["idempotency-key"]. Reuse key and bytes on retries. A successful conversion consumes one existing API credit. getVector returns a base64 embedded resource, preserving PDF/binary bytes. The server never reads local paths, fetches arbitrary image URLs, purchases plans or modifies billing. There are no automatic retries.\n\nUpload limits: 10 MiB, 4 million pixels, 4096 per side. Large base64 inputs/outputs can exceed a host's context limits; use the hosted OAuth connector's upload handoff for those clients. Keep keys private. [Generation source](https://github.com/vectali/api-tooling).\n`,
);

await put(
  "python",
  "vectali/__init__.py",
  "from .client import Vectali, VectaliError\n__all__ = ['Vectali', 'VectaliError']\n",
);

await cp(
  resolve(root, "templates/python/client.py"),
  resolve(output, "python/vectali/client.py"),
);

await put(
  "python",
  "vectali/_contract.py",
  `# Generated from OpenAPI. DO NOT EDIT.\nROUTES = ${JSON.stringify(routes)}\nLIMITS = ${JSON.stringify(spec["x-vectali-image-limits"])}\nFORMATS = ${JSON.stringify(formats)}\nIDEMPOTENCY_PATTERN = ${JSON.stringify(idempotencyPattern)}\n`,
);

await mkdir(resolve(output, "python/tests"), { recursive: true });

await cp(
  resolve(root, "templates/python/test_client.py"),
  resolve(output, "python/tests/test_client.py"),
);

await put(
  "python",
  "pyproject.toml",
  '[build-system]\nrequires = ["setuptools==80.9.0"]\nbuild-backend = "setuptools.build_meta"\n\n[project]\nname = "vectali"\nversion = "' +
    releaseVersion +
    '"\ndescription = "Vectali API client for image vectorization and vector downloads"\nrequires-python = ">=3.10"\nlicense = "Apache-2.0"\n\n[project.urls]\nRepository = "https://github.com/vectali/vectali-python"\n\n[tool.setuptools]\npackages = ["vectali"]\n',
);

await put(
  "python",
  "README.md",
  `# Vectali Python client\n\nPython 3.10+, standard library only at runtime. OpenAPI-derived routes and limits plus a tested Vectali multipart/binary adapter. This is a Vectali template target; Forge does not currently ship a Python generator.\n\nClone this repository, run \`python -m pip install .\` and \`python -m unittest discover -s tests\`. Package-registry publication is separate.\n\n\`\`\`python\nimport os\nfrom pathlib import Path\nfrom vectali import Vectali\nclient = Vectali(os.environ["VECTALI_API_KEY"])\nprint(client.get_allowance())\nresult = client.convert_image(Path("logo.png").read_bytes(),\n    idempotency_key="your-unique-request-uuid", filename="logo.png", content_type="image/png")\nPath("logo.svg").write_text(result["svg"], encoding="utf-8")\nPath("logo.pdf").write_bytes(client.get_vector(result["conversion_id"], "pdf"))\n\`\`\`\n\nLimits: 10 MiB, 4 million pixels, 4096 per side. A successful conversion uses one existing API credit; downloads do not. Reuse the same key AND bytes after uncertain failures. No automatic retries; HTTP failures raise VectaliError with status, details, request_id and retry_after. Default timeout is 260 seconds. Redirects are refused to protect credentials. Keep keys in environment variables, never source control or browser code. [Generation source](https://github.com/vectali/api-tooling).\n`,
);

for (const dir of ["cli", "mcp"]) {
  await mkdir(resolve(output, dir, "test"), { recursive: true });
  await cp(
    resolve(root, `templates/${dir}/integration.test.mjs`),
    resolve(output, dir, "test/integration.test.mjs"),
  );
}

for (const dir of ["typescript", "cli", "mcp"])
  await put(
    dir,
    ".github/workflows/test.yml",
    `name: Test\non: [push, pull_request]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803\n      - uses: actions/setup-node@249970729cb0ef3589644e2896645e5dc5ba9c38\n        with:\n          node-version: '26'\n      - run: npm ci --ignore-scripts\n      - run: npm test\n`,
  );

await put(
  "python",
  ".github/workflows/test.yml",
  `name: Test\non: [push, pull_request]\npermissions:\n  contents: read\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@d23441a48e516b6c34aea4fa41551a30e30af803\n      - uses: actions/setup-python@ece7cb06caefa5fff74198d8649806c4678c61a1\n        with:\n          python-version: '3.12'\n      - run: python -m pip install --no-deps .\n      - run: python -m unittest discover -s tests\n`,
);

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

await put(
  "openapi",
  ".github/workflows/schema-published.yml",
  await readFile(
    resolve(root, "templates/openapi/schema-published.yml"),
    "utf8",
  ),
);

const pipelineRevision =
  process.env.PIPELINE_REVISION ??
  execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim();
if (!/^[0-9a-f]{40}$/.test(pipelineRevision))
  throw new Error("Expected a pinned pipeline revision");
for (const target of dirs) {
  await put(
    target,
    ".github/workflows/receive.yml",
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
    uses: vectali/api-tooling/.github/workflows/consume.yml@${pipelineRevision}
    with:
      tag: \${{ inputs.tag || github.event.client_payload.tag }}
      target: ${target}
      pipeline_revision: ${pipelineRevision}
`,
  );
}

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
