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
