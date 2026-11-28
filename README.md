# Vectali API tooling pipeline

A reproducible OpenAPI-to-client pipeline inspired by [Cloudflare Forge](https://blog.cloudflare.com/forge-open-source-generation-pipeline/).

The application owns the public oRPC/Zod contract. It exports a reviewed OpenAPI snapshot here. This public repository contains only the contract, generation templates and client tooling; Vectali's application, vectorization engine, account records and credentials remain private.

| Distribution | Repository | Implementation |
| --- | --- | --- |
| OpenAPI and reference | [vectali/openapi](https://github.com/vectali/openapi) | Contract export and reference rendered from operations |
| TypeScript SDK | [vectali/vectali-typescript](https://github.com/vectali/vectali-typescript) | Forge TypeScript target plus Vectali multipart/binary adapter |
| Python client | [vectali/vectali-python](https://github.com/vectali/vectali-python) | Vectali standard-library template and schema-derived routes/limits |
| CLI | [vectali/vectali-cli](https://github.com/vectali/vectali-cli) | Generated TypeScript SDK plus reviewed terminal interface |
| Local MCP | [vectali/vectali-mcp](https://github.com/vectali/vectali-mcp) | Forge MCP metadata plus byte-safe stdio adapter |

Forge is experimental. Its current TypeScript target generates JSON methods, skipping multipart requests and binary responses. Its MCP runtime reads raw responses as text. The reviewed adapters implement those boundaries without patching Forge's generated files. The production OAuth MCP at https://api.vectali.com/mcp remains separate and unchanged. Python and CLI adapters are Vectali templates, not official built-in Forge language targets.

## Generate and test

Requirements: Node.js 26+, Python 3.10+, Git, Rustup. The exact Forge source revision, version and Rust toolchain are recorded in `forge.lock.json`. The installer builds the official source with its locked dependencies; it does not use the placeholder npm package.

```sh
npm ci --ignore-scripts
node install-forge.mjs
npm run generate
npm run check
npm test
```

The generator fails if the API's operation set changes without template review. `--check` generates into a temporary directory and compares every file. CI repeats that check and exercises multipart bytes, idempotency, non-UTF8 downloads, cancellation, errors, CLI behavior and MCP initialize/list/call. Tests use local/mock services and spend no live credits. Each output has schema SHA-256, Forge revision and template hashes in `provenance.json`.

## Update and publish

1. In the private application, update the public contract, run `node scripts/agents/generate-discovery.mjs`, run the endpoint/SDK integration checks and review the public-only diff.
2. Copy its generated OpenAPI snapshot here, run generation and tests, then review the generated diff in a PR. The CI job provides a deterministic generation preview in the PR diff. Generated output is checked in under `generated/`.
3. Publish the reviewed distribution directories with `node publish.mjs`. It checks org ownership, refuses unexpected working changes in existing destinations, commits and pushes only these directories. It never pushes application source.

Cross-repository publication is an explicit maintainer step using existing GitHub CLI authentication. CI is read-only and does not hold an organization-wide publishing token. Package registry publication (npm/PyPI), release signing and additional language targets are separate follow-up work. Initial packages are usable from their GitHub repositories.

## Security and billing

Keep `VECTALI_API_KEY` in an environment variable or a local client's private secret setting. Clients never purchase plans or alter billing. Conversion consumes existing paid/granted API credits; API and free browser exports are separate. Limits are 10 MiB, 4 million pixels and 4096 per side. Retry the same image using the same idempotency key after uncertain failures. No automatic retries. HTTP redirects are refused to avoid forwarding artwork or credentials to another origin. The local MCP server accepts base64 image bytes and does not read local files or fetch arbitrary image URLs.

Generated runtime code retains Forge's Apache-2.0 notice. Vectali adapters/templates are Apache-2.0. The private engine is not included in this license or these repositories.
