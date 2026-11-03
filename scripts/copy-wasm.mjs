// Copies the DWG reader (about 11 MB: a small JavaScript loader plus a WebAssembly file) into public/libredwg so the browser
// can load it from this site, only when someone chooses a DWG. Runs after npm install, and before dev and build. It is generated, so it is not kept in the
// project files. If the package is missing, DWG files are simply not available and everything else works.
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";

const root = "node_modules/@mlightcad/libredwg-web";
const files = [
  [`${root}/dist/libredwg-web.js`, "public/libredwg/dist/libredwg-web.js"],
  [`${root}/wasm/libredwg-web.js`, "public/libredwg/wasm/libredwg-web.js"],
  [`${root}/wasm/libredwg-web.wasm`, "public/libredwg/wasm/libredwg-web.wasm"],
];
if (files.every(([from]) => existsSync(from))) {
  let copied = 0;
  for (const [from, to] of files) {
    if (existsSync(to) && statSync(to).size === statSync(from).size) continue; // already there
    mkdirSync(to.replace(/\/[^/]+$/, ""), { recursive: true }); copyFileSync(from, to); copied++;
  }
  if (copied) console.log("DWG reader copied to public/libredwg");
} else {
  console.warn("DWG reader not installed: DWG files cannot be opened (DXF still works).");
}
