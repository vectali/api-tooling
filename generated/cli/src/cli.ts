#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { access, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { createClient, ApiError } from "./sdk/index.js";

export async function main(args = process.argv.slice(2)) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    strict: true,
    options: {
      output: { type: "string", short: "o" },
      format: { type: "string" },
      "idempotency-key": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });

  const [command, argument] = positionals;

  if (values.help || !command) {
    console.log(
      "Vectali: image vectorization API client\n\nvectali health\nvectali allowance\nvectali convert image.png --idempotency-key UUID [-o result.svg]\nvectali download CONVERSION_UUID --format svg|pdf|eps|dxf -o result.pdf\n\nSet VECTALI_API_KEY. Optional VECTALI_BASE_URL. Conversion spends one existing API credit; downloads do not. No automatic retries. Use the same key and image when retrying.",
    );

    return;
  }

  if (
    !["health", "allowance", "convert", "download"].includes(command) ||
    positionals.length > (["convert", "download"].includes(command) ? 2 : 1)
  )
    throw new Error("Unknown command or extra arguments. Run vectali --help.");
  const token = process.env.VECTALI_API_KEY;

  if (!token)
    throw new Error(
      "Set VECTALI_API_KEY in your environment. Do not pass secrets as command arguments.",
    );
  const client = createClient({ token, baseUrl: process.env.VECTALI_BASE_URL });

  if (values.output) {
    try {
      await access(values.output);
      throw new Error("Output already exists; choose another filename.");
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
  }

  if (command === "health" || command === "allowance") {
    console.log(
      JSON.stringify(
        command === "health" ? await client.health() : await client.getAllowance(),
        null,
        2,
      ),
    );

    return;
  }

  if (!argument) throw new Error("Supply an image path or conversion UUID.");

  if (command === "convert") {
    const key = values["idempotency-key"] ?? randomUUID();
    // Print before upload so an interrupted attempt can be recovered with the same key.
    console.error(`Idempotency-Key: ${key}`);

    const result = await client.convertImage({
      image: new Blob([await readFile(argument)]),
      filename: argument.split(/[\\/]/).pop(),
      idempotencyKey: key,
    });

    if (values.output) await writeFile(values.output, result.svg, { flag: "wx" });
    const { svg: _svg, ...metadata } = result;
    console.log(JSON.stringify(metadata, null, 2));

    return;
  }

  if (!values.output)
    throw new Error("Download requires --output; binary data is never printed to your terminal.");

  const format = values.format ?? "svg";

  if (format !== "svg" && format !== "pdf" && format !== "eps" && format !== "dxf")
    throw new Error("Use svg, pdf, eps or dxf format.");
  const result = await client.getVector({ conversionId: argument, format });

  await writeFile(values.output, result.bytes, { flag: "wx" });
  console.log(`Saved ${values.output} (${result.bytes.length} bytes).`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    if (error instanceof ApiError)
      console.error(
        `Vectali ${error.status}: ${error.message}${error.response.headers.get("X-Vectali-Request-Id") ? ` (request ${error.response.headers.get("X-Vectali-Request-Id")})` : ""}`,
      );
    else console.error(error instanceof Error ? error.message : "Vectali request failed.");
    process.exitCode = 1;
  });
