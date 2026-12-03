import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const bundle = await build();
const port = Number(process.env.PORT) || 4173;
const widgetPrefix = path.join(here, "widgets") + path.sep;

const types = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8"
};

function resolveFile(pathname) {
  if (pathname === "/" || pathname === "/demo.html") return path.join(here, "demo.html");
  if (pathname === "/demo.js") return path.join(here, "demo.js");
  if (pathname === "/janus.js") return bundle;

  const target = path.resolve(here, `.${pathname}`);
  return target.startsWith(widgetPrefix) ? target : null;
}

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
  } catch {
    response.writeHead(400, { "content-type": "text/plain; charset=utf-8" });
    response.end("Bad request");
    return;
  }

  const file = resolveFile(pathname);
  if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
    response.end("Not found");
    return;
  }

  response.writeHead(200, {
    "content-type": types[path.extname(file)] || "application/octet-stream",
    "cache-control": "no-store"
  });
  fs.createReadStream(file).pipe(response);
});

server.on("error", error => {
  if (error.code === "EADDRINUSE") {
    console.error(`Port ${port} is already in use. Try: PORT=4174 npm run demo`);
  } else {
    console.error(error);
  }
  process.exitCode = 1;
});

server.listen(port, () => {
  console.log(`\nJanus live demo: http://localhost:${port}`);
  console.log("Focus the probe input, scroll the list, then press Save config.");
  console.log("Press Ctrl+C to stop.\n");
});
