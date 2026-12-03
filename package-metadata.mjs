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
      return source.replace("  </PropertyGroup>", `    <Version>${version}</Version>
    <Authors>Vectali</Authors>
    <Description>${description}</Description>
    <PackageLicenseExpression>Apache-2.0</PackageLicenseExpression>
    <PackageProjectUrl>${homepage}</PackageProjectUrl>
    <PackageTags>${keywords.join(";")}</PackageTags>
    <RepositoryUrl>${url}</RepositoryUrl>
    <RepositoryType>git</RepositoryType>
    <PackageReadmeFile>README.md</PackageReadmeFile>
  </PropertyGroup>`).replace("</Project>", `  <ItemGroup>
    <None Include="../../README.md;../../NOTICE;../../provenance.json" Pack="true" PackagePath="/" />
  </ItemGroup>
</Project>`);
    });
  } else if (target === "java") {
    const profiles = await readFile(new URL("./templates/java-central-profile.xml", import.meta.url), "utf8");
    await edit("pom.xml", (source) => {
      if (source.includes("<id>central-release</id>")) return source;
      const metadata = `    <name>Vectali Java SDK</name>
    <description>${description}</description>
    <url>${homepage}</url>
    <licenses>
        <license>
            <name>Apache-2.0</name>
            <url>https://www.apache.org/licenses/LICENSE-2.0</url>
        </license>
    </licenses>
    <developers>
        <developer>
            <name>Sacha Arbonel</name>
            <email>sacha.arbonel@gmail.com</email>
            <organization>Vectali</organization>
            <organizationUrl>${homepage}</organizationUrl>
        </developer>
    </developers>
    <scm>
        <connection>scm:git:${url}.git</connection>
        <developerConnection>scm:git:ssh://git@github.com/vectali/${targets[target]}.git</developerConnection>
        <url>${url}</url>
        <tag>v${version}</tag>
    </scm>
`;
      return source
        .replace(/<version>[^<]+<\/version>/, `<version>${version}</version>`)
        .replace("    <properties>", `${metadata}    <properties>`)
        .replace("    <build>", `    <build>
        <resources>
            <resource>
                <directory>${"$"}{project.basedir}</directory>
                <targetPath>META-INF</targetPath>
                <includes>
                    <include>LICENSE</include>
                    <include>NOTICE</include>
                    <include>provenance.json</include>
                </includes>
            </resource>
        </resources>`)
        .replace("</project>", `    <profiles>
${profiles}    </profiles>
</project>`);
    });
  } else if (target === "php") {
    await editJson("composer.json", (value) => ({
      ...value,
      description,
      keywords: [...keywords, "sdk"],
      homepage,
      license: "Apache-2.0",
      authors: [{ name: "Vectali", email: "support@vectali.com", homepage }],
      support: { issues: `${url}/issues`, source: url, docs: `${homepage}/docs/` },
    }));
  } else if (target === "ruby") {
    await edit("vectali.gemspec", () => `# frozen_string_literal: true

require_relative "lib/vectali/version"

Gem::Specification.new do |spec|
  spec.name = "vectali"
  spec.version = Vectali::VERSION
  spec.summary = "Vectali SDK"
  spec.description = "${description}"
  spec.authors = ["Vectali"]
  spec.email = ["sacha.arbonel@gmail.com"]
  spec.license = "Apache-2.0"
  spec.homepage = "${homepage}"
  spec.required_ruby_version = ">= 3.1"
  spec.files = Dir.glob("lib/**/*.rb", base: __dir__).sort + %w[LICENSE NOTICE README.md provenance.json]
  spec.require_paths = ["lib"]
  spec.metadata = {
    "homepage_uri" => "${homepage}",
    "source_code_uri" => "${url}",
    "documentation_uri" => "${homepage}/docs/",
    "bug_tracker_uri" => "${url}/issues",
    "allowed_push_host" => "https://rubygems.org"
  }
end
`);
  }
}
