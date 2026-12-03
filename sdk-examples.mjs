export const examples = {
  typescript: `\`\`\`ts
import { readFile, writeFile } from "node:fs/promises";
import { Vectali } from "@vectali/sdk";

const client = new Vectali({ apiKey: process.env.VECTALI_API_KEY! });
const result = await client.convert(await readFile("logo.png"), { filename: "logo.png" });

await writeFile("logo.svg", result.svg, "utf8");
await writeFile("logo.pdf", (await client.download(result.conversionId, "pdf")).bytes);
\`\`\``,

  python: `\`\`\`python
import os
from pathlib import Path
from vectali import Vectali

client = Vectali(os.environ["VECTALI_API_KEY"])
result = client.convert_image(Path("logo.png"))
allowance = client.get_allowance()

Path("logo.svg").write_text(result.svg, encoding="utf-8")
Path("logo.pdf").write_bytes(client.get_vector(result.conversion_id, "pdf"))
print(allowance.free_api_conversions.remaining)
\`\`\``,

  go: `\`\`\`go
package main

import (
	"context"
	"log"
	"os"

	"github.com/vectali/vectali-go"
)

func main() {
	ctx := context.Background()
	client := vectali.NewClient(os.Getenv("VECTALI_API_KEY"))
	result, err := client.Convert(ctx, "logo.png")
	if err != nil {
		log.Fatal(err)
	}
	if err := os.WriteFile("logo.svg", []byte(result.Svg), 0644); err != nil {
		log.Fatal(err)
	}
	pdf, err := client.Download(ctx, result.ConversionID, "pdf")
	if err != nil {
		log.Fatal(err)
	}
	if err := os.WriteFile("logo.pdf", pdf, 0644); err != nil {
		log.Fatal(err)
	}
}
\`\`\``,

  java: `\`\`\`java
import com.vectali.client.VectaliClient;
import java.nio.file.Files;
import java.nio.file.Path;

class Example {
    public static void main(String[] args) throws Exception {
        var client = new VectaliClient(System.getenv("VECTALI_API_KEY"));
        var result = client.convert(Path.of("logo.png"));

        Files.writeString(Path.of("logo.svg"), result.svg());
        Files.write(Path.of("logo.pdf"), client.download(result.conversionId(), "pdf"));
    }
}
\`\`\``,

  csharp: `\`\`\`csharp
using Vectali.Client;

using var client = new VectaliClient(Environment.GetEnvironmentVariable("VECTALI_API_KEY")!);
var result = await client.ConvertAsync("logo.png");

await File.WriteAllTextAsync("logo.svg", result.Svg);
await File.WriteAllBytesAsync("logo.pdf", await client.DownloadAsync(result.ConversionId, "pdf"));
\`\`\``,

  php: `\`\`\`php
<?php
require 'vendor/autoload.php';

$client = new Vectali\\Client(getenv('VECTALI_API_KEY'));
$result = $client->convert('logo.png');

file_put_contents('logo.svg', $result->svg);
file_put_contents('logo.pdf', $client->download($result->conversionId, 'pdf'));
\`\`\``,

  ruby: `\`\`\`ruby
require 'pathname'
require 'vectali'

client = Vectali::Client.new(ENV.fetch('VECTALI_API_KEY'))
result = client.convert(Pathname('logo.png'))

File.write('logo.svg', result.svg)
File.binwrite('logo.pdf', client.download(result.conversion_id, 'pdf'))
\`\`\``,
};
