// يوقّع إضافة Firefox لدى Mozilla (قناة unlisted)، ويحفظ النسخة الموقّعة في extension-signed/ لتُنشر بدل غير الموقّعة.
// التشغيل: AMO_JWT_ISSUER=... AMO_JWT_SECRET=... npm run sign
// المفتاحان من https://addons.mozilla.org/developers/addon/api/key/
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { unzipSync } from "fflate";

const { AMO_JWT_ISSUER: key, AMO_JWT_SECRET: secret } = process.env;
if (!key || !secret) throw new Error("ينقص AMO_JWT_ISSUER وAMO_JWT_SECRET");
const root = new URL("../", import.meta.url).pathname;
const source = mkdtempSync(join(tmpdir(), "xrd-"));
for (const [name, data] of Object.entries(unzipSync(new Uint8Array(readFileSync(`${root}public/extension.xpi`))))) writeFileSync(join(source, name), data);
const { version } = JSON.parse(readFileSync(join(source, "manifest.json"), "utf8"));
const out = mkdtempSync(join(tmpdir(), "xrd-signed-"));
const run = spawnSync("npx", ["--yes", "web-ext@10", "sign", "--channel=unlisted", `--source-dir=${source}`, `--artifacts-dir=${out}`], { stdio: "inherit", env: { ...process.env, WEB_EXT_API_KEY: key, WEB_EXT_API_SECRET: secret } });
const file = readdirSync(out).find((f) => f.endsWith(".xpi"));
if (run.status || !file) process.exit(run.status || 1);
mkdirSync(`${root}extension-signed`, { recursive: true });
const target = `extension-signed/xrd-${version}.xpi`;
try {
  renameSync(join(out, file), root + target);
} catch {
  writeFileSync(root + target, readFileSync(join(out, file)));
}
console.log(`حُفظت ${target}. نفّذ npm run build ثم انشر.`);
