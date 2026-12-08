// Fails when release metadata disagrees with itself, so a bad tag never becomes a release.
//   node scripts/check-release.mjs            checks the files
//   node scripts/check-release.mjs 0.7.2      also checks that the tag matches the version
import { readFileSync } from "node:fs";

const read = file => JSON.parse(readFileSync(new URL(`../${file}`, import.meta.url), "utf8"));
const manifest = read("manifest.json");
const pkg = read("package.json");
const versions = read("versions.json");
const api = read("api.json");
// A branch name is not a tag: only trust the environment on tag builds.
const tag = process.argv[2] ?? (process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : "") ?? "";
const problems = [];

const semver = /^\d+\.\d+\.\d+$/;
if (!semver.test(manifest.version)) problems.push(`manifest.json version "${manifest.version}" is not x.y.z`);
if (!semver.test(manifest.minAppVersion)) problems.push(`manifest.json minAppVersion "${manifest.minAppVersion}" is not x.y.z`);
if (pkg.version !== manifest.version) problems.push(`package.json version ${pkg.version} differs from manifest.json ${manifest.version}`);
if (api.janusVersion !== manifest.version) {
  problems.push(`api.json janusVersion ${api.janusVersion} differs from manifest.json ${manifest.version}`);
}
if (versions[manifest.version] !== manifest.minAppVersion) {
  problems.push(`versions.json maps ${manifest.version} to ${versions[manifest.version] ?? "nothing"}, expected ${manifest.minAppVersion}`);
}
for (const [version, minimum] of Object.entries(versions)) {
  if (!semver.test(version) || !semver.test(minimum)) problems.push(`versions.json entry "${version}": "${minimum}" is not x.y.z`);
}
if (typeof manifest.isDesktopOnly !== "boolean") problems.push("manifest.json isDesktopOnly must be true or false");
if (/^(this|a|an)\b.*\bplugin\b/i.test(manifest.description) || !/[.!?]$/.test(manifest.description)) {
  problems.push("manifest.json description should not start with 'This is a plugin' and should end with a period");
}
if (manifest.description.length > 250) problems.push("manifest.json description is over 250 characters");
if (/obsidian/i.test(manifest.id)) problems.push("manifest.json id must not contain 'obsidian'");
if (tag) {
  if (tag.startsWith("v")) problems.push(`tag "${tag}" must not start with "v"; Obsidian requires the tag to equal the version`);
  else if (tag !== manifest.version) problems.push(`tag "${tag}" does not match manifest.json version ${manifest.version}`);
}

if (problems.length) {
  console.error(`Release check failed:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`Release metadata is consistent for ${manifest.version}${tag ? ` (tag ${tag})` : ""}.`);
