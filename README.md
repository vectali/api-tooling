# Vectali API generation and releases

This repository owns the generator, templates, tests and release automation. The application owns its oRPC contract. SDK repositories contain generated distributions.

```mermaid
flowchart LR
  A[Application contract] -->|api-v tag or approved manual release| B[openapi contract release]
  B -->|schema.published| C[Generate and test here]
  C --> D[clients-v release with verified bundles]
  D -->|tooling.published| E[OpenAPI, TypeScript, Python, CLI and MCP repositories]
  E --> F[Verify digest, test, commit and release]
```

The contract release contains `openapi.json` and `contract-manifest.json`. Its manifest pins the contract hash, schema version, application source commit and this generator's commit. The generator verifies those inputs, builds the pinned Forge source, generates and tests all five distributions, and publishes deterministic archives plus a release manifest. Receivers download only from this repository, verify the manifest and bundle hashes, test the distribution, and publish their own GitHub release. Receivers use this repository's reusable workflow at an exact commit.

Neither the event payload nor a mutable `main` branch supplies a schema URL or executable code. A payload contains only a validated release tag. Replaying a release verifies receipts and resumes delivery. Altered bytes, mismatched generator pins, reused versions with different output, path traversal and version downgrades fail. Repository concurrency prevents overlapping releases. Ordinary pull requests get read-only CI and no publisher secrets.

Generated bundles contain source, tests, documentation and provenance. They exclude `.github`, and extraction rejects any archive containing it. Receiving updates preserve their existing `.github` controls. This keeps reviewed workflow code separate from generated data and lets receiver tokens publish with Contents write alone.

## Forge multipart support

`forge.lock.json` pins the tested Vectali fork commit for [cloudflare/forge#184](https://github.com/cloudflare/forge/pull/184). The fork adds native FormData uploads and byte-preserving downloads. The TypeScript SDK uses those generated operations; its thin Vectali wrapper supplies input validation, idempotency keys, origin restrictions and download metadata. Once upstream merges the change, update the lock to a tested upstream commit and rerun the same tests.

The Python client is a Vectali template target using the standard library. Forge supplies the TypeScript client and MCP metadata. The local MCP server and CLI share the generated TypeScript client. The hosted OAuth MCP service is separate.

## Development

Node.js 26+, Python 3.10+, Rust 1.99.0 and Git are required. Install the Rust toolchain before the Forge build.

```sh
npm ci --ignore-scripts
node install-forge.mjs
npm run generate
npm run check
npm test
node --test test/*.test.mjs
```

`fixtures/openapi.json` is a development fixture, not the publication input. Release generation consumes the exact published contract asset:

```sh
node release.mjs input --tag api-v0.1.2
node generate.mjs --spec .cache/input/openapi.json --manifest .cache/input/contract-manifest.json --version 0.1.2
npm test
node release.mjs publish
node release.mjs dispatch --tag clients-v0.1.2
```

These commands use the existing GitHub CLI login locally, or a short-lived workflow token. They never store a personal token in CI.

## Publisher access

Use an organization-owned GitHub App named **Vectali API Releases** with only repository **Contents: Read and write** plus mandatory metadata read. Install it only on `api-tooling`, `openapi`, `vectali-typescript`, `vectali-python`, `vectali-cli` and `vectali-mcp`. No organization, Actions, billing, members or private application access is required.

Set `API_RELEASE_APP_ID` as a variable and `API_RELEASE_APP_KEY` as an encrypted secret on `openapi` and `api-tooling`. The application's contract publisher also needs that ID/key, but the App installation can still be limited to the six public repositories. Each job requests a short-lived installation token narrowed further: application → openapi, openapi → api-tooling, api-tooling → the five distribution repositories. Receiver jobs use only their own repository token. The token action revokes installation tokens when the job ends.

GitHub requires fresh account verification to register/install the App. No personal GitHub token should be copied into Actions secrets. Missing access fails with a concrete message instead of silently skipping delivery.

## Workflow installation

Install or upgrade workflow controls separately with an operator's existing authorized access. From a clean, reviewed commit of this repository:

```sh
node bootstrap.mjs --target typescript --directory /path/to/vectali-typescript
git -C /path/to/vectali-typescript diff -- .github
```

Review, commit and push that workflow diff. Repeat for `openapi`, `python`, `cli` and `mcp` using each existing repository checkout. The helper validates the destination remote and pins both the reusable workflow and receiver code to the current 40-character commit. For OpenAPI it also installs the contract event forwarder. Existing test workflows remain in place. This initial installation or deliberate receiver-code upgrade is separate from SDK/spec publication; later data releases do not rewrite workflow pins.

The first hosted `0.1.1` receiver test exposed a GitHub restriction on workflow-file updates by repository tokens. Those receivers failed before pushing. Version `0.1.2` separates workflow installation from release data; the old release assets remain unchanged.

## Releases and recovery

The application publishes a contract only after its export matches the deployed API and focused checks pass. Contract tags are `api-vX.Y.Z`, generator bundle tags `clients-vX.Y.Z`, and consumer tags `vX.Y.Z`. Schema version in OpenAPI can differ from the distribution release version.

A new generator revision requires a new distribution version and a new contract manifest, even if the schema bytes stay the same. Releases are never overwritten by this pipeline. Corrections use another version. Re-run the `Release generated clients` workflow with the original contract tag to resume generation or delivery. Re-run a receiver with the published `clients-v` tag to repair that receiver. A same-version receipt mismatch requires investigation and a new release, not `--clobber` or a forced push.

GitHub source releases are supported now. npm/PyPI publication requires separate registry access and is not claimed by these workflows. No real conversion credits are spent by the tests.
