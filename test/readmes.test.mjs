import assert from "node:assert/strict";
import { test } from "node:test";
import { registry } from "../registry.mjs";
import { logoBanner, renderReadme } from "../readmes.mjs";

for (const target of Object.keys(registry)) {
  test(`${target} README opens with the light and dark Vectali logos`, () => {
    const readme = renderReadme(target, "0.3.1");
    assert.ok(readme.startsWith(logoBanner + "\n# "));
    for (const theme of ["dark", "light"])
      assert.ok(readme.includes(
        `https://raw.githubusercontent.com/vectali/.github/main/assets/vectali-logo-${theme}.svg#gh-${theme}-mode-only`,
      ));
    assert.doesNotMatch(readme, /\u2014/);
  });

  test(`${target} README distinguishes upload limits, tracing limits and billing`, () => {
    const readme = renderReadme(target, "0.5.0");
    for (const term of [
      "## Pricing",
      "https://vectali.com/pricing/#api",
      "3 free lifetime hosted trial conversions",
      "$19/month for 500 conversions",
      "$1,199/month for 100,000 conversions",
      "store=false",
    ]) assert.ok(readme.includes(term), term);
    assert.match(readme, /10 MiB.*36 MP.*8,192 px per side/);
    assert.match(readme, /4 MP.*4,096 px per side.*resizes.*before tracing/);
    assert.doesNotMatch(readme, /Max resolution \| 4,000,000/);
  });
}

const sdkExamples = {
  typescript: ["npm install @vectali/sdk", "result.svg", "result.conversionId"],
  python: ["pip install vectali", "result.svg", "result.conversion_id", "allowance.free_api_conversions.remaining"],
  go: ["go get github.com/vectali/vectali-go@v0.4.0", "result.Svg", "result.ConversionID"],
  java: ["<artifactId>vectali-java</artifactId>", "result.svg()", "result.conversionId()"],
  csharp: ["dotnet add package Vectali.Client", "result.Svg", "result.ConversionId"],
  php: ["composer require vectali/vectali", "$result->svg", "$result->conversionId"],
  ruby: ["gem install vectali", "result.svg", "result.conversion_id"],
};
for (const [target, terms] of Object.entries(sdkExamples)) {
  test(`${target} README shows a registry install and accessors on the Forge DTO`, () => {
    const readme = renderReadme(target, "0.4.0");
    for (const term of terms) assert.ok(readme.includes(term), term);
  });
}
