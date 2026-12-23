// يبني الإضافة من extension/ وsrc/fill/fill.js:
//   public/extension.zip  لمتصفحات Chromium على الكمبيوتر
//   public/extension.xpi  لـFirefox على الكمبيوتر والجوال. إن وُجدت نسخة موقّعة لهذا الإصدار في extension-signed/ تُستخدم بدلاً منها
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { zipSync } from "fflate";

const root = new URL("../", import.meta.url);
const read = (path) => new Uint8Array(readFileSync(new URL(path, root)));
const files = Object.fromEntries(readdirSync(new URL("extension/", root)).map((f) => [f, read(`extension/${f}`)]));
files["fill.js"] = read("src/fill/fill.js");
files["icon.png"] = read("public/icon-192.png");
const manifest = JSON.parse(new TextDecoder().decode(files["manifest.json"]));

const firefox = {
  ...manifest,
  background: { scripts: ["background.js"] },
  browser_specific_settings: {
    gecko: {
      id: "xrd@rauto-report-x-abunoaf.vercel.app",
      strict_min_version: "142.0",
      // الاسم والبريد وروابط المنشورات تُكتب في نموذج X ليستلمها X
      data_collection_permissions: { required: ["personallyIdentifyingInfo", "websiteContent"] },
    },
    gecko_android: { strict_min_version: "142.0" },
  },
};
const pack = (name, data) => {
  mkdirSync(new URL("public/", root), { recursive: true });
  writeFileSync(new URL(`public/${name}`, root), data);
  console.log(`${name}: ${data.length} bytes`);
};
const zip = (list) => zipSync(list, { mtime: new Date("2026-01-01") });
pack("extension.zip", zip(files));
const signed = `extension-signed/xrd-${manifest.version}.xpi`;
const isSigned = existsSync(new URL(signed, root));
const { "README.txt": _, ...rest } = files;
pack("extension.xpi", isSigned ? read(signed) : zip({ ...rest, "manifest.json": new TextEncoder().encode(JSON.stringify(firefox, null, 2)) }));
mkdirSync(new URL("src/generated/", root), { recursive: true });
writeFileSync(new URL("src/generated/extension.json", root), JSON.stringify({ version: manifest.version, signed: isSigned }));
