// Publish only reviewed public tooling. Never point this at the application root.
import { cp, mkdir, readFile } from "node:fs/promises";
import { resolve, basename } from "node:path";
import { execFileSync } from "node:child_process";
import { parseArgs } from "node:util";

const root = import.meta.dirname;
const { values } = parseArgs({ options: { directory: { type: "string" } }, strict: true });

if (!values.directory)
  throw new Error("Supply --directory /absolute/path/outside-this-checkout for public Git clones.");

const workspace = resolve(values.directory);

if (workspace === root || workspace.startsWith(root + "/"))
  throw new Error("Publication clones must live outside the source checkout.");

const gh = (args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
const membership = JSON.parse(gh(["api", "user/memberships/orgs/vectali"]));

if (membership.state !== "active" || membership.role !== "admin")
  throw new Error("An active Vectali organization owner is required.");

const existing = JSON.parse(
  gh(["repo", "list", "vectali", "--limit", "1000", "--json", "name,visibility"]),
);

const targets = {
  "api-tooling": root,
  openapi: resolve(root, "generated/openapi"),
  "vectali-typescript": resolve(root, "generated/typescript"),
  "vectali-python": resolve(root, "generated/python"),
  "vectali-cli": resolve(root, "generated/cli"),
  "vectali-mcp": resolve(root, "generated/mcp"),
};

const git = (cwd, args) => execFileSync("git", args, { cwd, encoding: "utf8" }).trim();

await mkdir(workspace, { recursive: true });

for (const [name, source] of Object.entries(targets)) {
  const current = existing.find((repo) => repo.name === name);

  if (current && current.visibility !== "PUBLIC")
    throw new Error(`${name} exists but is not public; review it manually.`);
  const target = resolve(workspace, name);
  let present = false;

  try {
    await readFile(resolve(target, ".git/HEAD"));
    present = true;
  } catch {}

  if (!current)
    gh([
      "repo",
      "create",
      `vectali/${name}`,
      "--public",
      "--description",
      name === "api-tooling"
        ? "Reproducible Vectali API clients and tooling generated with Cloudflare Forge."
        : `Vectali ${name.replace("vectali-", "")} API tooling.`,
      "--disable-issues=false",
      "--disable-wiki",
    ]);

  if (!present) {
    gh(["repo", "clone", `vectali/${name}`, target]);
  } else {
    const origin = git(target, ["remote", "get-url", "origin"]);

    if (!origin.endsWith(`vectali/${name}.git`) && !origin.endsWith(`vectali/${name}`))
      throw new Error("Unexpected publication checkout origin.");

    if (git(target, ["status", "--porcelain"]))
      throw new Error(`Refusing to overwrite uncommitted files in ${target}`);
    git(target, ["pull", "--ff-only"]);
  }

  git(target, ["rm", "-r", "--ignore-unmatch", "--", "."]);
  await cp(source, target, {
    recursive: true,
    filter: (path) =>
      ![".git", "node_modules", "dist", ".cache", "__pycache__"].includes(basename(path)),
  });
  git(target, ["add", "--all"]);

  if (git(target, ["diff", "--cached", "--name-only"]))
    git(target, ["commit", "-m", "Generate API tooling from the public Vectali contract"]);
  git(target, ["branch", "-M", "main"]);
  git(target, ["push", "-u", "origin", "main"]);
  gh([
    "api",
    `repos/vectali/${name}`,
    "--method",
    "PATCH",
    "-f",
    "homepage=https://vectali.com/docs/",
    "-F",
    "has_wiki=false",
  ]);
  console.log(`https://github.com/vectali/${name} ${git(target, ["rev-parse", "HEAD"])}`);
}
