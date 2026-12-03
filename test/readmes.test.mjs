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
