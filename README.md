# Vectali API generation and releases

This repository owns the generator, templates, tests and release automation. The application owns its oRPC contract. SDK repositories contain generated distributions.

```mermaid
flowchart LR
  A[Application contract] -->|api-v tag or approved manual release| B[openapi contract release]
  B -->|schema.published| C[Generate and test here]
  C --> D[clients-v release with verified bundles]
  D -->|tooling.published| E[Ten distribution repositories]
  E --> F[Verify digest, test, commit and release]
  F --> G[Publish package or warm registry]
```

The contract release contains `openapi.json` and `contract-manifest.json`. Its manifest pins the contract hash, schema version, application source commit and this generator's commit. The generator verifies those inputs, builds the pinned Forge source, generates and tests all ten distributions, and publishes deterministic archives plus a release manifest. Receivers download only from this repository, verify the manifest and bundle hashes, test the distribution, and publish their own GitHub release. Receivers use this repository's reusable workflow at an exact commit.

Neither the event payload nor a mutable `main` branch supplies a schema URL or executable code. A payload contains only a validated release tag. Replaying a release verifies receipts and resumes delivery. Altered bytes, mismatched generator pins, reused versions with different output, path traversal and version downgrades fail. Repository concurrency prevents overlapping releases. Ordinary pull requests get read-only CI and no publisher secrets.

Generated bundles contain source, tests, documentation and provenance. They exclude `.github`, and extraction rejects any archive containing it. Receiving updates preserve their existing `.github` controls. This keeps reviewed workflow code separate from generated data and lets receiver tokens publish with Contents write alone.

## Forge multipart support

`forge.lock.json` pins the tested Vectali fork commit for [cloudflare/forge#184](https://github.com/cloudflare/forge/pull/184). The fork adds native FormData uploads and byte-preserving downloads. The TypeScript SDK uses those generated operations; its thin Vectali wrapper supplies input validation, idempotency keys, origin restrictions and download metadata. Once upstream merges the change, update the lock to a tested upstream commit and rerun the same tests.

The Python client is a Vectali template target using the standard library. Forge supplies the TypeScript client and MCP metadata. The local MCP server and CLI share the generated TypeScript client. The hosted OAuth MCP service is separate.

## Development

Node.js 20+ (generated packages compile with TypeScript 5.9+), Python 3.10+, Rust 1.99.0, Java 21+ (generation/verification), Maven, Go 1.26.5, .NET 8+, PHP 8.4/Composer, Ruby 4.0.10/Bundler 4.0.3 and Git are required for full verification. The generated Java client targets Java 11+ and Go targets 1.23+. Install the Rust toolchain before the Forge build.

```sh
npm ci --ignore-scripts
node install-forge.mjs
node openapi-generator.mjs
npm run generate
npm run check
npm test
node --test test/*.test.mjs
```

`fixtures/openapi.json` is a development fixture, not the publication input. Release generation consumes the exact published contract asset:

```sh
node release.mjs input --tag api-v0.2.0
node generate.mjs --spec .cache/input/openapi.json --manifest .cache/input/contract-manifest.json --version 0.2.0
npm test
node release.mjs publish
node release.mjs dispatch --tag clients-v0.2.0
```

These commands use the existing GitHub CLI login locally, or a short-lived workflow token. They never store a personal token in CI.

## Publisher access

Use an organization-owned GitHub App named **Vectali API Releases** with only repository **Contents: Read and write** plus mandatory metadata read. Install it only on `api-tooling`, `openapi`, `vectali-typescript`, `vectali-python`, `vectali-cli`, `vectali-mcp`, `vectali-go`, `vectali-java`, `vectali-dotnet`, `vectali-php` and `vectali-ruby`. No organization, Actions, billing, members or private application access is required.

Set `API_RELEASE_APP_ID` as a variable and `API_RELEASE_APP_KEY` as an encrypted secret on `openapi` and `api-tooling`. The application's contract publisher also needs that ID/key, but the App installation can still be limited to the eleven public repositories. Each job requests a short-lived installation token narrowed further: application → openapi, openapi → api-tooling, api-tooling → the ten distribution repositories. Receiver jobs use only their own repository token. The token action revokes installation tokens when the job ends.

GitHub requires fresh account verification to register/install the App. No personal GitHub token should be copied into Actions secrets. Missing access fails with a concrete message instead of silently skipping delivery.

## Workflow installation

Install or upgrade workflow controls separately with an operator's existing authorized access. From a clean, reviewed commit of this repository:

```sh
node bootstrap.mjs --target typescript --directory /path/to/vectali-typescript
git -C /path/to/vectali-typescript diff -- .github
```

Review, commit and push that workflow diff. Repeat for every target in `targets.json` using each existing repository checkout. The helper validates the destination remote and pins `receive.yml` and `publish.yml` to the current 40-character commit. For OpenAPI it also installs the contract event forwarder. Existing test workflows remain in place. This initial installation or deliberate receiver-code upgrade is separate from SDK/spec publication; later data releases do not rewrite workflow pins.

The first hosted `0.1.1` receiver test exposed a GitHub restriction on workflow-file updates by repository tokens. Those receivers failed before pushing. Version `0.1.2` separates workflow installation from release data; the old release assets remain unchanged.

## Releases and recovery

The application publishes a contract only after its export matches the deployed API and focused checks pass. Contract tags are `api-vX.Y.Z`, generator bundle tags `clients-vX.Y.Z`, and consumer tags `vX.Y.Z`. Schema version in OpenAPI can differ from the distribution release version.

A new generator revision requires a new distribution version and a new contract manifest, even if the schema bytes stay the same. Releases are never overwritten by this pipeline. Corrections use another version. Re-run the `Release generated clients` workflow with the original contract tag to resume generation or delivery. Re-run a receiver with the published `clients-v` tag to repair that receiver. A same-version receipt mismatch requires investigation and a new release, not `--clobber` or a forced push.

The receive workflow passes the published GitHub release tag to the reusable package workflow. Retry registry publishing directly from the target repository's main branch:

```sh
gh workflow run publish.yml -R vectali/vectali-python --ref main -f tag=v0.3.1
```

The package workflow resolves the tag to its commit, then builds from that commit with the pinned registry metadata. OpenAPI stays on GitHub Releases. Go verifies that the public module proxy serves the tagged module. No real conversion credits are spent by the tests.

| Registry | Repository configuration |
| --- | --- |
| npm | Set `NPM_TOKEN` for the first publish. To use Trusted Publishing, authorize GitHub owner `vectali`, the target repo, and both `publish.yml` and `receive.yml` with direct publish enabled. Set `NPM_TRUSTED_PUBLISHING=true` as a repository variable. |
| PyPI | Set `PYPI_API_TOKEN` or configure GitHub Trusted Publishers for `vectali/vectali-python`, one each for `publish.yml` and `receive.yml`, with the environment field empty. The top-level upload jobs handle OIDC. |
| RubyGems | Set `RUBYGEMS_API_KEY` with the Push rubygems scope. |
| NuGet | Set `NUGET_API_KEY` with push access for `Vectali.Client`. |
| Maven Central | Verify `com.vectali` in Central Portal. Set `MAVEN_CENTRAL_USERNAME` and `MAVEN_CENTRAL_TOKEN` to the Portal user-token pair, `MAVEN_GPG_KEY` to the armored signing key and `MAVEN_GPG_PASSPHRASE` if required. Publish the matching public key to a supported keyserver. |
| Packagist | Submit `vectali/vectali-php` to Packagist. Enable the GitHub integration or set `PACKAGIST_USERNAME` and `PACKAGIST_TOKEN` to request updates from CI. |

## SDK language coverage

The target registry is `targets.json`. Generation, tests, bundle publication, dispatch and receiver repository validation read the same registry. Adding a target requires an implemented generator backend, reviewed configuration, a transport test and a bootstrapped receiver; a registry entry alone cannot pass a release.

| Language / target       | Backend                                | Source repository         |
| ----------------------- | -------------------------------------- | ------------------------- |
| TypeScript / JavaScript | pinned Forge                           | vectali-typescript        |
| Python                  | standard-library template              | vectali-python            |
| Go                      | pinned OpenAPI Generator               | vectali-go                |
| Java                    | pinned OpenAPI Generator, native HTTP  | vectali-java              |
| C# / .NET 8            | pinned OpenAPI Generator, generic host | vectali-dotnet            |
| PHP                     | pinned OpenAPI Generator, Guzzle       | vectali-php               |
| Ruby                    | pinned OpenAPI Generator, Faraday      | vectali-ruby              |
| CLI / MCP               | shared Forge TypeScript client         | vectali-cli / vectali-mcp |
| OpenAPI                 | canonical application contract         | openapi                   |

This matches the seven SDK languages listed by [Vectorizer.AI](https://vectorizer.ai/api/documentation), checked November 28, 2026. It does not copy their implementation or claim equal SDK maturity. [Forge's current targets](https://github.com/cloudflare/forge) do not include the five additional languages. `openapi-generator.lock.json` pins the official 7.28.0 JAR and its SHA-256, verified on installation and before every invocation.

The new generator adapter derives an ephemeral OAS 3.0 projection from the published OAS 3.1 contract because the generator's OAS 3.1 support mishandles const/nullable unions. Tests preserve routes, enum/const constraints, nullability, bounds, authentication and image limits. The original public OpenAPI asset remains byte-for-byte unchanged. Unsupported union forms stop generation for review. C# includes a small configuration extension for enum collection wire values, timeout and redirect defaults; HTTP operations remain generated.

Each of the five new clients runs against a real local HTTP server: health, allowance, two multipart uploads with identical bytes/key, idempotent result accounting, four byte-exact binary downloads, a revoked key, rate-limit status/headers, and a redirect trap. The server independently checks request count, multipart field/filename and bytes, key headers and no redirect leakage. The tests use fixture credits only. PHP, Ruby and .NET restores use reviewed locks; Go uses go.sum/read-only module mode; Maven dependency and plugin versions are pinned in its generated POM.
