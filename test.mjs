import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = import.meta.dirname;
const generated = process.env.GENERATED_DIR ?? resolve(root, "generated");

for (const target of ["typescript", "cli", "mcp"]) {
  const cwd = resolve(generated, target);
  execFileSync("npm", ["ci", "--ignore-scripts"], { cwd, stdio: "inherit" });
  execFileSync("npm", ["test"], { cwd, stdio: "inherit" });
}

execFileSync("python3", ["-m", "unittest", "discover", "-s", "tests"], {
  cwd: resolve(generated, "python"),
  stdio: "inherit",
});
