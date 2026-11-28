import { execFileSync } from "node:child_process";
import { cp, rm } from "node:fs/promises";
import { join } from "node:path";

export async function syncDistribution(stage, checkout) {
  // Reviewed workflow controls stay pinned independently of generated releases.
  const tracked = execFileSync("git", ["ls-files", "-z"], {
    cwd: checkout,
    encoding: "utf8",
  })
    .split("\0")
    .filter((file) => file && !file.startsWith(".github/"));
  for (const file of tracked) await rm(join(checkout, file), { force: true });
  await cp(stage, checkout, {
    recursive: true,
    filter: (file) =>
      ![
        ".github",
        "node_modules",
        "dist",
        "__pycache__",
        "vectali.egg-info",
        "build",
        "target",
        "bin",
        "obj",
        "vendor",
        ".bundle",
      ].some((name) => file.split("/").includes(name)),
  });
}
