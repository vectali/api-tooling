import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { targets } from "./registry.mjs";

const keywords = ["vectali", "vectorization", "raster-to-vector", "svg"];
const homepage = "https://vectali.com";
const description = "Vectali API client for image vectorization and vector downloads";
const repositoryUrl = (target) => `https://github.com/vectali/${targets[target]}`;

export const npmPackages = Object.freeze({
  typescript: "@vectali/sdk",
  cli: "@vectali/cli",
  mcp: "@vectali/mcp",
});

export function npmMetadata(target) {
  const url = repositoryUrl(target);
  return {
    name: npmPackages[target],
    license: "Apache-2.0",
    homepage,
    repository: { type: "git", url: `git+${url}.git` },
    bugs: { url: `${url}/issues` },
    keywords: [...keywords, target === "typescript" ? "sdk" : target],
    publishConfig: { access: "public", registry: "https://registry.npmjs.org/" },
  };
}

export async function pythonMetadata(version) {
  return (await readFile(new URL("./templates/python/pyproject.toml", import.meta.url), "utf8"))
    .replace('"VERSION"', JSON.stringify(version));
}

export async function updatePackageMetadata(target, directory, version) {
  async function edit(file, update) {
    const path = resolve(directory, file);
    await writeFile(path, update(await readFile(path, "utf8")));
  }
  function editJson(file, update) {
    return edit(file, (source) => JSON.stringify(update(JSON.parse(source)), null, 2) + "\n");
  }

  const url = repositoryUrl(target);
  if (Object.hasOwn(npmPackages, target)) {
    await editJson("package.json", (value) => ({ ...value, ...npmMetadata(target) }));
  } else if (target === "python") {
    await writeFile(resolve(directory, "pyproject.toml"), await pythonMetadata(version));
  } else if (target === "csharp") {
    await edit("src/Vectali.Client/Vectali.Client.csproj", (source) => {
      if (source.includes("<PackageReadmeFile>")) return source;
      return source.replace("    <RepositoryType>", `    <PackageReadmeFile>README.md</PackageReadmeFile>
    <PackageProjectUrl>${homepage}</PackageProjectUrl>
    <RepositoryType>`).replace("</Project>", `  <ItemGroup>
    <None Include="../../README.md" Pack="true" PackagePath="/" />
  </ItemGroup>

</Project>`);
    });
  } else if (target === "java") {
    await edit("pom.xml", (source) => source
      .replace(/<url>[^<]+<\/url>/, `<url>${homepage}</url>`)
      .replace(/<description>[^<]+<\/description>/, `<description>${description}</description>`)
      .replace(/<scm>[\s\S]*?<\/scm>/, `<scm>
        <connection>scm:git:${url}.git</connection>
        <developerConnection>scm:git:ssh://git@github.com/vectali/${targets[target]}.git</developerConnection>
        <url>${url}</url>
    </scm>`)
      .replace(/<email>[^<]+<\/email>/, "<email>support@vectali.com</email>"));
  } else if (target === "php") {
    await editJson("composer.json", (value) => ({
      ...value,
      description,
      keywords: [...keywords, "sdk"],
      homepage,
      license: "Apache-2.0",
      support: { issues: `${url}/issues`, source: url, docs: `${homepage}/docs/` },
    }));
  } else if (target === "ruby") {
    await edit("vectali.gemspec", (source) => source
      .replace(/s\.homepage\s*= .*/, `s.homepage    = "${homepage}"`)
      .replace(/s\.description\s*= .*/, `s.description = "${description}"`)
      .replace(/s\.metadata\s*= \{\}/, `s.metadata    = {
    "homepage_uri" => "${homepage}",
    "source_code_uri" => "${url}",
    "documentation_uri" => "${homepage}/docs/",
    "bug_tracker_uri" => "${url}/issues",
    "allowed_push_host" => "https://rubygems.org"
  }`));
  }
}
