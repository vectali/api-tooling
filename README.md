<a href="https://vectali.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/vectali/.github/main/assets/vectali-logo-dark.svg#gh-dark-mode-only">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/vectali/.github/main/assets/vectali-logo-light.svg#gh-light-mode-only">
    <img alt="Vectali" width="240" src="https://raw.githubusercontent.com/vectali/.github/main/assets/vectali-logo-light.svg">
  </picture>
</a>

# Vectali API Tooling

This repository provides the official generator and test harness for Vectali's OpenAPI SDKs, CLI, and local MCP server. It also contains the release workflows for those packages and the OpenAPI specification.

[Docs](https://vectali.com/docs/) · [API Keys](https://app.vectali.com/api) · [Pricing](https://vectali.com/pricing/#api)

## SDKs and tools

| Target | Repository | Get started |
| --- | --- | --- |
| TypeScript | [vectali-typescript](https://github.com/vectali/vectali-typescript) | [Install](https://github.com/vectali/vectali-typescript#install) |
| Python | [vectali-python](https://github.com/vectali/vectali-python) | [Install](https://github.com/vectali/vectali-python#install) |
| Go | [vectali-go](https://github.com/vectali/vectali-go) | [Install](https://github.com/vectali/vectali-go#install) |
| Java | [vectali-java](https://github.com/vectali/vectali-java) | [Install](https://github.com/vectali/vectali-java#install) |
| C# / .NET | [vectali-dotnet](https://github.com/vectali/vectali-dotnet) | [Install](https://github.com/vectali/vectali-dotnet#install) |
| PHP | [vectali-php](https://github.com/vectali/vectali-php) | [Install](https://github.com/vectali/vectali-php#install) |
| Ruby | [vectali-ruby](https://github.com/vectali/vectali-ruby) | [Install](https://github.com/vectali/vectali-ruby#install) |
| CLI | [vectali-cli](https://github.com/vectali/vectali-cli) | [Run with npx](https://github.com/vectali/vectali-cli#quickstart) |
| Local MCP server | [vectali-mcp](https://github.com/vectali/vectali-mcp) | [Run with npx](https://github.com/vectali/vectali-mcp#run-with-npx) |
| OpenAPI | [openapi](https://github.com/vectali/openapi) | [Download the spec](https://api.vectali.com/openapi.json) |

## Local development

The seven SDKs, CLI, and local MCP server are generated from OpenAPI 3.1 with the [pinned Cloudflare Forge fork](./forge.lock.json). The SDKs and local tools have no external runtime dependencies.

Use Node.js 26 and Rust 1.99.0 for generation. The full test suite also uses Python 3.10+, Go, a JDK with Java 11 support, .NET 8+, PHP 8.2+ with Composer, and Ruby 3.1+. Maven is used for publishing Java packages. See the [CI toolchains](.github/actions/toolchains/action.yml) for the versions used in Actions.

```sh
npm ci --ignore-scripts
node install-forge.mjs
npm run generate
npm run check
npm test
```

Generation and tests use the bundled OpenAPI fixture by default.

Run `node --test test/*.test.mjs` for the tooling unit tests.

Licensed under [Apache-2.0](./LICENSE).
