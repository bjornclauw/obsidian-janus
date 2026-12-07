import fs from "node:fs";
import path from "node:path";

/** `import text from "./file.d.ts?raw"` inlines the file's text into the bundle. */
export const rawTextPlugin = {
  name: "raw-text",
  setup(build) {
    build.onResolve({ filter: /\?raw$/ }, args => ({
      path: path.resolve(args.resolveDir, args.path.replace(/\?raw$/, "")),
      namespace: "raw-text"
    }));
    build.onLoad({ filter: /.*/, namespace: "raw-text" }, args => ({
      contents: `export default ${JSON.stringify(fs.readFileSync(args.path, "utf8"))};`,
      loader: "js",
      watchFiles: [args.path]
    }));
  }
};
