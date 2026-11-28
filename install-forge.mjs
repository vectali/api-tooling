import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const root = import.meta.dirname;
const lock = JSON.parse(readFileSync(resolve(root, "forge.lock.json"), "utf8"));
const source = resolve(root, ".cache", `forge-${lock.revision}`);

mkdirSync(resolve(root, ".cache"), { recursive: true });

if (!existsSync(resolve(source, ".git")))
  execFileSync(
    "git",
    ["clone", "--filter=blob:none", "--no-checkout", lock.repository, source],
    {
      stdio: "inherit",
    },
  );

execFileSync("git", ["checkout", "--detach", lock.revision], {
  cwd: source,
  stdio: "inherit",
});

const actual = execFileSync("git", ["rev-parse", "HEAD"], {
  cwd: source,
  encoding: "utf8",
}).trim();

if (actual !== lock.revision) throw new Error("Forge source revision mismatch");

execFileSync("cargo", ["build", "--release", "--locked"], {
  cwd: source,
  stdio: "inherit",
});

console.log(resolve(source, "target/release/forge"));
