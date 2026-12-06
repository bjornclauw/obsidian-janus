// stripActiveContent check: markup keeps its structure, everything that can run script goes.
import { chromium } from "playwright";
import esbuild from "esbuild";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const built = await esbuild.build({
  entryPoints: [path.join(here, "..", "..", "src", "sanitize.ts")],
  bundle: true,
  format: "iife",
  globalName: "san",
  write: false
});

const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
const page = await browser.newPage();
await page.setContent("<body></body>");
await page.addScriptTag({ content: built.outputFiles[0].text });
const run = markup => page.evaluate(m => window.san.stripActiveContent(m), markup);

const hostile = await run(
  '<div class="a" onclick="x()"><img src=x onerror=alert(1)><a href=" JaVa\tScript:alert(1)">l</a>' +
  '<script>alert(1)</script><iframe srcdoc="<script>1</script>"></iframe><object data="x"></object>' +
  '<button formaction="javascript:1">b</button></div>'
);
assert.equal(hostile.stripped, true);
for (const needle of ["onclick", "onerror", "script", "srcdoc", "<object", "formaction"]) {
  assert.ok(!hostile.markup.toLowerCase().includes(needle), `${needle} survived: ${hostile.markup}`);
}
assert.ok(hostile.markup.includes('class="a"'));

const clean = await run('<ul><li class="x"><a href="https://example.com">ok</a></li></ul><svg><path d="M0 0"/></svg>');
assert.equal(clean.stripped, false);
assert.ok(clean.markup.includes('href="https://example.com"') && clean.markup.includes("<path"));

await browser.close();
console.log("sanitize checks passed.");
