// يجمع الإضافة في public/extension.zip، ويضيف إليها سكربت التعبئة المشترك مع الواجهة.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";

const root = new URL("../", import.meta.url);
const files = Object.fromEntries(readdirSync(new URL("extension/", root)).map((f) => [f, new Uint8Array(readFileSync(new URL(`extension/${f}`, root)))]));
files["fill.js"] = new Uint8Array(readFileSync(new URL("src/fill/fill.js", root)));
files["icon.png"] = new Uint8Array(readFileSync(new URL("public/icon-192.png", root)));
JSON.parse(new TextDecoder().decode(files["manifest.json"]));
const zip = zipSync(files, { mtime: new Date("2026-01-01") });
mkdirSync(new URL("public/", root), { recursive: true });
writeFileSync(new URL("public/extension.zip", root), zip);
console.log(`extension.zip: ${Object.keys(files).length} files, ${zip.length} bytes`);
