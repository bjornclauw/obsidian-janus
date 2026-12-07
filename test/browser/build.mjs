import esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rawTextPlugin } from "../../scripts/esbuild-raw.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, "../..");

/** Bundles the real renderer against the stub Obsidian host. */
export async function build() {
  const outfile = path.join(here, ".build", "janus.js");
  await esbuild.build({
    entryPoints: [path.join(repo, "src", "main.ts")],
    bundle: true,
    plugins: [rawTextPlugin],
    format: "iife",
    globalName: "JanusBundle",
    alias: { obsidian: path.join(here, "obsidian-stub.js") },
    outfile,
    logLevel: "error",
    target: "es2018"
  });
  return outfile;
}
