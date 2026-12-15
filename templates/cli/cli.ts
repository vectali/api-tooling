#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import {
  access,
  open,
  readFile,
  realpath,
  unlink,
  writeFile,
} from "node:fs/promises";
import { basename, dirname, extname, join } from "node:path";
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
      "remove-background": { type: "string" },
      "remove-checkerboard": { type: "boolean" },
      enhance: { type: "string" },
      palette: { type: "string" },
      "geometric-snap": { type: "string" },
      "geometry-snap": { type: "string" },
      "no-store": { type: "boolean" },
      help: { type: "boolean", short: "h" },
    },
  });

  const [command, argument] = positionals;

  if (values.help || !command) {
    console.log(
      "Vectali: image vectorization API client\n\nvectali health\nvectali allowance\nvectali convert image.png [--idempotency-key UUID] [--remove-background preserve|auto|graphic] [--remove-checkerboard] [--enhance off|auto|clean2x] [--palette COLORS] [--geometric-snap off|standard|cad] [--no-store] [-o result.svg|-]\nvectali download CONVERSION_UUID --format svg|pdf|eps|dxf -o result.pdf\n\nConvert saves beside the input as <basename>.svg by default; -o - writes SVG to stdout.\nSet VECTALI_API_KEY for account operations. Health needs no key. Optional VECTALI_BASE_URL. Conversion spends one existing API credit; downloads do not. No automatic retries. Use the same key and image when retrying.",
    );

    return;
  }

  if (
    !["health", "allowance", "convert", "download"].includes(command) ||
    positionals.length > (["convert", "download"].includes(command) ? 2 : 1)
  )
    throw new Error("Unknown command or extra arguments. Run vectali --help.");
  const token = process.env.VECTALI_API_KEY;

  if (!token && command !== "health")
    throw new Error(
      "Set VECTALI_API_KEY in your environment. Do not pass secrets as command arguments.",
    );
  const client = createClient({ token, baseUrl: process.env.VECTALI_BASE_URL });

  if (values.output && command !== "convert") {
    try {
      await access(values.output);
      throw new Error("Output already exists; choose another filename.");
    } catch (error) {
      if (!(
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT"
      ))
        throw error;
    }
  }

  if (command === "health" || command === "allowance") {
    console.log(
      JSON.stringify(
        command === "health"
          ? await client.health()
          : await client.getAllowance(),
        null,
        2,
      ),
    );

    return;
  }

  if (!argument) throw new Error("Supply an image path or conversion UUID.");

  if (command === "convert") {
    const output =
      values.output ??
      join(dirname(argument), `${basename(argument, extname(argument))}.svg`);
    const image = new Blob([await readFile(argument)]);
    // Reserve the destination before spending a credit, including checking write permissions.
    const file = output === "-" ? undefined : await open(output, "wx");
    try {
      const key = values["idempotency-key"] ?? randomUUID();
      // Print before upload so an interrupted attempt can be recovered with the same key.
      console.error(`Idempotency-Key: ${key}`);
      const result = await client.convertImage({
        image,
        filename: basename(argument),
        idempotencyKey: key,
        removeBackground: values["remove-background"],
        removeCheckerboard: values["remove-checkerboard"],
        enhance: values.enhance,
        palette: values.palette,
        geometricSnap: values["geometric-snap"],
        geometrySnap: values["geometry-snap"],
        store: values["no-store"] ? false : undefined,
      });
      if (file) await file.writeFile(result.svg);
      else process.stdout.write(result.svg);
      const { svg: _svg, ...metadata } = result;
      if (file) console.log(JSON.stringify(metadata, null, 2));
      else console.error(JSON.stringify(metadata, null, 2));
    } catch (error) {
      if (file) await unlink(output);
      throw error;
    } finally {
      await file?.close();
    }

    return;
  }

  if (!values.output)
    throw new Error(
      "Download requires --output; binary data is never printed to your terminal.",
    );

  const format = values.format ?? "svg";

  if (
    format !== "svg" &&
    format !== "pdf" &&
    format !== "eps" &&
    format !== "dxf"
  )
    throw new Error("Use svg, pdf, eps or dxf format.");
  const result = await client.getVector({ conversionId: argument, format });

  await writeFile(values.output, result.bytes, { flag: "wx" });
  console.log(`Saved ${values.output} (${result.bytes.length} bytes).`);
}

const entry = process.argv[1]
  ? await realpath(process.argv[1]).catch(() => undefined)
  : undefined;
if (entry && import.meta.url === pathToFileURL(entry).href)
  main().catch((error) => {
    if (error instanceof ApiError)
      console.error(
        `Vectali ${error.status}: ${error.message}${error.response.headers.get("X-Vectali-Request-Id") ? ` (request ${error.response.headers.get("X-Vectali-Request-Id")})` : ""}`,
      );
    else
      console.error(
        error instanceof Error ? error.message : "Vectali request failed.",
      );
    process.exitCode = 1;
  });
