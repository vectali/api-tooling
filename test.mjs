import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = import.meta.dirname;

for (const target of ["typescript", "cli", "mcp"]) {
  const cwd = resolve(root, "generated", target);
  execFileSync(
    process.execPath,
    [resolve(root, "node_modules/typescript/bin/tsc"), "--project", resolve(cwd, "tsconfig.json")],
    { cwd, stdio: "inherit" },
  );
  execFileSync(
    process.execPath,
    ["--test", `test/${target === "typescript" ? "client" : "integration"}.test.mjs`],
    { cwd, stdio: "inherit" },
  );
}

execFileSync("python3", ["-m", "unittest", "discover", "-s", "tests"], {
  cwd: resolve(root, "generated/python"),
  stdio: "inherit",
});
