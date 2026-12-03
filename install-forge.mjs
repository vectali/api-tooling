import { readFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

const root = import.meta.dirname;
const lock = JSON.parse(readFileSync(resolve(root, "forge.lock.json"), "utf8"));
const source = resolve(root, ".cache", `forge-${lock.revision}`);
const binary = resolve(source, "target/release", process.platform === "win32" ? "forge.exe" : "forge");
const git = (args, stdio = "inherit") => execFileSync("git", args, { cwd: source, stdio, encoding: "utf8" });

mkdirSync(resolve(root, ".cache"), { recursive: true });

if (!existsSync(resolve(source, ".git")))
  execFileSync("git", ["clone", "--filter=blob:none", "--no-checkout", lock.repository, source], { stdio: "inherit" });

if (git(["rev-parse", "HEAD"], "pipe").trim() !== lock.revision || !existsSync(resolve(source, "rust-toolchain.toml"))) {
  // The pinned commit is on the fork's generator branch and may not be on its default branch.
  git(["fetch", "--filter=blob:none", "origin", lock.revision]);
  git(["checkout", "--detach", lock.revision]);
}

if (git(["rev-parse", "HEAD"], "pipe").trim() !== lock.revision)
  throw new Error("Forge source revision mismatch");
git(["diff", "--quiet", "HEAD", "--"]);

const toolchain = readFileSync(resolve(source, "rust-toolchain.toml"), "utf8");
if (toolchain.match(/^channel\s*=\s*"([^"]+)"/m)?.[1] !== lock.rust)
  throw new Error("Forge Rust toolchain mismatch");

const expectedVersion = `forge ${lock.version}`;
function hasPinnedBinary() {
  if (!existsSync(binary)) return false;
  try {
    return execFileSync(binary, ["--version"], { encoding: "utf8" }).trim() === expectedVersion;
  } catch {
    return false;
  }
}
if (!hasPinnedBinary())
  execFileSync("cargo", [`+${lock.rust}`, "build", "--release", "--locked"], { cwd: source, stdio: "inherit" });
if (!hasPinnedBinary()) throw new Error(`Expected ${expectedVersion}`);
console.log(binary);
