const LINKS =
  "[Documentation](https://vectali.com/docs/) · [Code Examples](https://vectali.com/docs/code-examples/) · [API Keys](https://app.vectali.com/api) · [Pricing](https://vectali.com/pricing/#api)";

const ASSETS = "https://raw.githubusercontent.com/vectali/.github/main/assets";
export const logoBanner = `<a href="https://vectali.com">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="${ASSETS}/vectali-logo-dark.svg#gh-dark-mode-only">
    <source media="(prefers-color-scheme: light)" srcset="${ASSETS}/vectali-logo-light.svg#gh-light-mode-only">
    <img alt="Vectali" width="240" src="${ASSETS}/vectali-logo-light.svg">
  </picture>
</a>
`;

const LIMITS_TABLE = `## Limits & Billing

| Limit | Value |
| --- | --- |
| Input formats | PNG, JPG, GIF, BMP, WebP |
| Output formats | SVG, PDF, EPS, DXF |
| Max file size | 10 MiB |
| Max resolution | 4,000,000 pixels (4096 px max per side) |
| Billing | 3 free hosted trial conversions included; 1 credit per successful conversion, downloads are free |

- **Idempotent retries:** Every conversion accepts an \`Idempotency-Key\` (auto-generated UUID v4 if omitted). Reuse the same key and image bytes after an uncertain network error to avoid double-charging.
- **No automatic retries:** Failed requests raise a structured error with HTTP status, \`X-Vectali-Request-Id\`, and \`Retry-After\`.
- **Server-side only:** Keep \`VECTALI_API_KEY\` in server environment variables, never in browser code, prompts, or Git.
- **Safe transport defaults:** 260-second timeout, redirects disabled, and cookies ignored.
`;

export function renderReadme(target, version) {
  return `${logoBanner}\n${readmeBody(target, version)}`;
}

function readmeBody(target, version) {
  switch (target) {
    case "openapi":
      return `# Vectali OpenAPI Specification

Canonical OpenAPI contract for the Vectali raster-to-vector API (PNG, JPG, GIF, BMP, WebP to SVG, PDF, EPS, and DXF).

${LINKS} · [Live Spec](https://api.vectali.com/openapi.json)

## Files

- [\`openapi.json\`](./openapi.json) - Machine-readable OpenAPI 3.1 contract
- [\`REFERENCE.md\`](./REFERENCE.md) - Operation and response summary
- [\`provenance.json\`](./provenance.json) - Contract SHA-256 and release provenance

## Authentication

Pass a server-side bearer API key created at [app.vectali.com/api](https://app.vectali.com/api):

\`\`\`http
Authorization: Bearer YOUR_VECTALI_API_KEY
\`\`\`

\`GET /health\` is public and requires no credentials.

${LIMITS_TABLE}
## Official SDKs & Tooling

- **TypeScript / Node.js:** [vectali/vectali-typescript](https://github.com/vectali/vectali-typescript)
- **Python:** [vectali/vectali-python](https://github.com/vectali/vectali-python)
- **CLI:** [vectali/vectali-cli](https://github.com/vectali/vectali-cli)
- **Local MCP Server:** [vectali/vectali-mcp](https://github.com/vectali/vectali-mcp)
- **Go:** [vectali/vectali-go](https://github.com/vectali/vectali-go)
- **Java:** [vectali/vectali-java](https://github.com/vectali/vectali-java)
- **C# / .NET:** [vectali/vectali-dotnet](https://github.com/vectali/vectali-dotnet)
- **PHP:** [vectali/vectali-php](https://github.com/vectali/vectali-php)
- **Ruby:** [vectali/vectali-ruby](https://github.com/vectali/vectali-ruby)

---

Apache-2.0 · Published via [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "typescript":
      return `# Vectali TypeScript SDK

Official Node.js & TypeScript client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires Node.js 20+ and TypeScript 5.9+.

${LINKS}

## Install

Install from this GitHub release (\`v${version}\`):

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-typescript.git
cd vectali-typescript && npm install && npm run build
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`ts
import { readFile, writeFile } from "node:fs/promises";
import { Vectali } from "@vectali/sdk"; // or "./dist/index.js" when built from source

const client = new Vectali({ apiKey: process.env.VECTALI_API_KEY! });
const result = await client.convert(await readFile("logo.png"), { filename: "logo.png" });

await writeFile("logo.svg", result.svg, "utf8");
await writeFile("logo.pdf", (await client.download(result.conversionId, "pdf")).bytes);
\`\`\`

## Key Methods

| Method | Description |
| --- | --- |
| \`client.convert(input, options?)\` | Accepts \`File\`, \`Blob\`, \`Uint8Array\`, or \`ArrayBuffer\`. Options: \`filename\`, \`contentType\`, \`idempotencyKey\`, \`signal\`. |
| \`client.download(conversionId, format, options?)\` | Downloads \`"svg"\`, \`"pdf"\`, \`"eps"\`, or \`"dxf"\` as \`{ bytes: Uint8Array, contentType }\`. Free after conversion. |
| \`client.getAllowance(options?)\` | Returns current monthly plan allowance, granted credits, and remaining free trial conversions. |
| \`new Vectali().health(options?)\` | Public health check; sends no \`Authorization\` header. |

- Constructor options: \`{ apiKey?, baseUrl?, timeoutMs? }\` (defaults to \`260_000\` ms).
- Failed requests throw \`ApiError\` with \`status\`, \`details\`, and response headers (\`X-Vectali-Request-Id\`, \`Retry-After\`).
- Results use camelCase (\`conversionId\`, \`allowanceUsedThisCall\`). Lower-level \`createClient\`, \`convertImage\`, and \`getVector\` remain exported for compatibility.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "python":
      return `# Vectali Python SDK

Official zero-dependency Python client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires Python 3.10+ (standard library only, ships \`py.typed\` for mypy and Pyright).

${LINKS}

## Install

Install directly from this GitHub release (\`v${version}\`):

\`\`\`bash
pip install "git+https://github.com/vectali/vectali-python.git@v${version}"
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`python
import os
from pathlib import Path
from vectali import Vectali

client = Vectali(os.environ["VECTALI_API_KEY"])
result = client.convert_image(Path("logo.png"))

Path("logo.svg").write_text(result["svg"], encoding="utf-8")
Path("logo.pdf").write_bytes(client.get_vector(result["conversion_id"], vector_format="pdf"))
\`\`\`

## Key Methods

| Method | Description |
| --- | --- |
| \`client.convert_image(image, ...)\` | Accepts \`pathlib.Path\` (infers filename and MIME type), \`bytes\`, or a borrowed binary stream. Returns typed \`Conversion\` dict. |
| \`client.get_vector(conversion_id, vector_format="pdf")\` | Downloads \`"svg"\`, \`"pdf"\`, \`"eps"\`, or \`"dxf"\` as raw \`bytes\`. Free after conversion. |
| \`client.get_allowance()\` | Returns typed \`BillingSummary\` dict including monthly allowance, granted credits, and \`freeApiConversions\`. |
| \`Vectali().health()\` | Public health check; works without an API key and sends no \`Authorization\` header. |

- \`VectaliError\` exposes \`status\`, \`details\`, \`request_id\`, and \`retry_after\`.
- Borrowed binary streams passed to \`convert_image\` are never closed by the SDK.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "cli":
      return `# Vectali CLI

Convert raster images to SVG, PDF, EPS, and DXF straight from your terminal or CI scripts. Requires Node.js 20+.

${LINKS}

## Install

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-cli.git
cd vectali-cli && npm install && npm run build
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test immediately.

## Quickstart

\`\`\`bash
export VECTALI_API_KEY="your_server_api_key"

# Check remaining credits and free trial conversions
node dist/cli.js allowance

# Vectorize an image to SVG
node dist/cli.js convert logo.png -o logo.svg

# Download PDF, EPS, or DXF from a saved conversion ID (no extra credit)
node dist/cli.js download CONVERSION_UUID --format pdf -o logo.pdf
\`\`\`

## Commands & Behavior

| Command | Description |
| --- | --- |
| \`health\` | Public API health check (no \`VECTALI_API_KEY\` required). |
| \`allowance\` | Prints monthly plan, granted credits, and remaining free trial conversions. |
| \`convert <file> [-o path] [--idempotency-key key]\` | Vectorizes an image. Defaults to \`<basename>.svg\`; pass \`-o -\` to write SVG to stdout and metadata to stderr. |
| \`download <id> --format <svg\|pdf\|eps\|dxf> -o <path>\` | Downloads any vector format from an existing conversion without spending another credit. |

- Prints the \`Idempotency-Key\` before uploading so you can safely retry the exact same key and bytes after an interrupted upload.
- Reserves output destinations before uploading and never overwrites existing files.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "mcp":
      return `# Vectali Local MCP Server

Local stdio Model Context Protocol (MCP) server for Vectali, authenticated with your server-side API key. Requires Node.js 20+.

> **Using ChatGPT, Claude Desktop, or Cursor remotely?** Prefer the hosted OAuth MCP server at \`https://api.vectali.com/mcp\` (no local build or API key config required). Use this package when you need a local stdio MCP server or local workspace file uploads.

${LINKS} · [For Agents](https://vectali.com/agents/)

## Install

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-mcp.git
cd vectali-mcp && npm install && npm run build
\`\`\`

## Client Configuration

\`\`\`json
{
  "mcpServers": {
    "vectali-local": {
      "command": "node",
      "args": ["/absolute/path/to/vectali-mcp/dist/server.js"],
      "env": {
        "VECTALI_API_KEY": "SET_PRIVATELY_IN_YOUR_CLIENT",
        "VECTALI_WORKSPACE_ROOTS": "[\\"/absolute/path/to/your/workspace\\"]"
      }
    }
  }
}
\`\`\`

## Tools Exposed

| Tool | Description |
| --- | --- |
| \`convertImage\` | Traces an image into clean SVG paths. Accepts \`{ path, filename?, contentType? }\` (preferred to save LLM context tokens) or \`{ content: BASE64, filename?, contentType? }\`. Optional \`idempotency_key\`. |
| \`getVector\` | Retrieves \`svg\`, \`pdf\`, \`eps\`, or \`dxf\` for a previous \`conversion_id\` as an embedded resource without spending another credit. |
| \`getAllowance\` | Reads remaining API credits, monthly plan allowance, and free trial conversions. |
| \`health\` | Public API health check. |

## Local File Security

- Local file reads are **disabled by default** until \`VECTALI_WORKSPACE_ROOTS\` is set to a JSON array of explicit, trusted absolute directories.
- Path traversal, symlink escapes, non-regular files, and files over 10 MiB are rejected.
- Base64 payloads are capped at 13,981,016 characters (10 MiB decoded).
- Never fetches arbitrary URLs, never purchases plans, and never modifies billing.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "go":
      return `# Vectali Go SDK

Official Go client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires Go 1.23+.

${LINKS} · [API Reference](./REFERENCE.md)

## Install

\`\`\`bash
go get github.com/vectali/vectali-go@v${version}
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`go
package main

import (
	"context"
	"os"

	vectali "github.com/vectali/vectali-go"
)

func convertLogo(ctx context.Context) ([]byte, error) {
	client := vectali.NewClient(os.Getenv("VECTALI_API_KEY"))
	result, err := client.Convert(ctx, "logo.png")
	if err != nil {
		return nil, err
	}
	return client.Download(ctx, result.ConversionId, "pdf")
}
\`\`\`

## Key Methods

- \`client.Convert(ctx, input, opts...)\` accepts a file path, \`[]byte\`, or \`io.Reader\` (with optional \`ConvertOptions{Filename, IdempotencyKey}\`). Readers remain open.
- \`client.Download(ctx, conversionID, format)\` returns raw \`[]byte\` in memory (\`"svg"\`, \`"pdf"\`, \`"eps"\`, \`"dxf"\`). Temporary files are never leaked to callers.
- \`client.GetAllowance(ctx)\` and \`client.Health(ctx)\` inspect account credits and public API health.
- Configure \`vectali.WithBaseURL(...)\` and \`vectali.WithTimeout(...)\` on \`NewClient\`. Failures return \`ResponseError\` with the HTTP response preserved.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "java":
      return `# Vectali Java SDK

Official Java client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires Java 11+ and Maven.

${LINKS} · [API Reference](./REFERENCE.md)

## Install

Build from this GitHub release (\`v${version}\`):

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-java.git
cd vectali-java && mvn -Dmaven.test.skip=true package
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`java
import com.vectali.client.VectaliClient;
import java.nio.file.Files;
import java.nio.file.Path;

var client = new VectaliClient(System.getenv("VECTALI_API_KEY"));
var result = client.convert(Path.of("logo.png"));

Files.writeString(Path.of("logo.svg"), result.getSvg());
Files.write(Path.of("logo.pdf"), client.download(result.getConversionId(), "pdf"));
\`\`\`

## Key Methods

- \`client.convert(...)\` accepts \`Path\`, \`byte[]\`, or \`InputStream\` (borrowed streams remain open), with optional filename and \`idempotencyKey\` overloads.
- \`client.download(conversionId, format)\` returns in-memory \`byte[]\` for \`"svg"\`, \`"pdf"\`, \`"eps"\`, or \`"dxf"\`.
- \`client.getAllowance()\` and \`client.health()\` inspect credits and public API status.
- Optional constructors configure custom base URL and timeout. Failures throw \`ApiException\` with HTTP status and response headers.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "csharp":
      return `# Vectali C# / .NET SDK

Official .NET client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires .NET 8+.

${LINKS} · [API Reference](./REFERENCE.md)

## Install

Build from this GitHub release (\`v${version}\`) and reference \`src/Vectali.Client/Vectali.Client.csproj\`:

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-dotnet.git
cd vectali-dotnet && dotnet build src/Vectali.Client/Vectali.Client.csproj
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`csharp
using Vectali.Client;

using var client = new VectaliClient(Environment.GetEnvironmentVariable("VECTALI_API_KEY")!);
var result = await client.ConvertAsync("logo.png");

await File.WriteAllTextAsync("logo.svg", result.Svg);
await File.WriteAllBytesAsync("logo.pdf", await client.DownloadAsync(result.ConversionId, "pdf"));
\`\`\`

## Key Methods & Dependency Injection

- \`ConvertAsync(...)\` accepts a file path, \`byte[]\`, or \`Stream\` (borrowed streams remain open) with optional \`filename\`, \`contentType\`, and \`idempotencyKey\`.
- \`DownloadAsync(conversionId, format)\` returns in-memory \`byte[]\` for \`"svg"\`, \`"pdf"\`, \`"eps"\`, or \`"dxf"\`.
- \`GetAllowanceAsync()\` and \`HealthAsync()\` inspect credits and public API status.
- For ASP.NET Core / DI, import \`Vectali.Client.Extensions\` and call \`services.AddVectali(apiKey)\` to register a container-managed \`VectaliClient\`.
- Failures throw \`VectaliException\` with HTTP status, response headers, and response body.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "php":
      return `# Vectali PHP SDK

Official PHP client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires PHP 8.1+ (\`curl\`, \`json\`, \`mbstring\`).

${LINKS} · [API Reference](./REFERENCE.md)

## Install

Install from this GitHub release (\`v${version}\`):

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-php.git
cd vectali-php && composer install --no-scripts --no-plugins
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`php
<?php
require 'vendor/autoload.php';

$client = new Vectali\\Client(getenv('VECTALI_API_KEY'));
$result = $client->convert('logo.png');

file_put_contents('logo.svg', $result->getSvg());
file_put_contents('logo.pdf', $client->download($result->getConversionId(), 'pdf'));
\`\`\`

## Key Methods

- \`$client->convert($input, filename: ..., idempotencyKey: ...)\` accepts a file path, binary string, \`SplFileObject\`, or stream resource (borrowed streams remain open).
- \`$client->download($conversionId, $format)\` returns a binary string in memory for \`'svg'\`, \`'pdf'\`, \`'eps'\`, or \`'dxf'\`.
- \`$client->getAllowance()\` and \`$client->health()\` inspect credits and public API status.
- Optional constructor arguments set \`baseUrl\` and \`timeout\`. Failures throw \`ApiException\` with status, headers, and response body.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    case "ruby":
      return `# Vectali Ruby SDK

Official Ruby client for converting raster artwork to clean SVG, PDF, EPS, and DXF vectors. Requires Ruby 3.2+ and Bundler 4.

${LINKS} · [API Reference](./REFERENCE.md)

## Install

Install from this GitHub release (\`v${version}\`):

\`\`\`bash
git clone --branch v${version} https://github.com/vectali/vectali-ruby.git
cd vectali-ruby && bundle install
\`\`\`

> Every Vectali account includes **3 free hosted API trial conversions** so you can test end-to-end before choosing a plan.

## Quickstart

\`\`\`ruby
require 'pathname'
require 'vectali'

client = Vectali::Client.new(ENV.fetch('VECTALI_API_KEY'))
result = client.convert(Pathname('logo.png'))

File.write('logo.svg', result.svg)
File.binwrite('logo.pdf', client.download(result.conversion_id, 'pdf'))
\`\`\`

## Key Methods

- \`client.convert(input, filename: nil, idempotency_key: nil)\` accepts \`Pathname\`, a file path string, a binary \`String\`, or an \`IO\` stream (borrowed streams remain open).
- \`client.download(conversion_id, format)\` returns a binary \`String\` in memory for \`'svg'\`, \`'pdf'\`, \`'eps'\`, or \`'dxf'\`.
- \`client.get_allowance\` and \`client.health\` inspect credits and public API status.
- Optional \`base_url:\` and \`timeout:\` constructor keyword arguments configure transport. Failures raise \`ApiError\` with status and response headers.

${LIMITS_TABLE}
---

Apache-2.0 · Source & tests in [vectali/api-tooling](https://github.com/vectali/api-tooling) (\`v${version}\`).
`;

    default:
      throw new Error(`Unknown README target: ${target}`);
  }
}
