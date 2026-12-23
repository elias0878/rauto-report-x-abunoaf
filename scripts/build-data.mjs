// يحوّل أوزان النموذج والمعجم إلى ملفات JSON صغيرة تُحمَّل عند فتح المحلل فقط.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import vm from "node:vm";

const root = new URL("../", import.meta.url);
const load = (file, key) => {
  const ctx = { window: {} };
  vm.runInNewContext(readFileSync(new URL(`data/${file}`, root), "utf8"), ctx);
  return ctx.window[key];
};

const model = load("arabic-abuse-model.js", "XRD_ARABIC_MODEL");
const lexicon = load("arabic-lexicon.js", "XRD_ARABIC_LEXICON");
const weightScale = 100;
const idfScale = 20;
const out = {
  intercept: model.intercept,
  threshold: model.threshold ?? 0.7,
  strongThreshold: model.strongThreshold ?? 1.25,
  weightScale,
  idfScale,
  features: model.features.map((f) => f[0]).join("\n"),
  weights: model.features.map((f) => Math.round(f[1] * weightScale)),
  idf: model.features.map((f) => Math.round(f[2] * idfScale)),
};
if (out.features.split("\n").length !== model.features.length) throw new Error("feature contains a newline");

mkdirSync(new URL("src/generated/", root), { recursive: true });
writeFileSync(new URL("src/generated/model.json", root), JSON.stringify(out));
writeFileSync(new URL("src/generated/lexicon.json", root), JSON.stringify(lexicon));
console.log(`model: ${model.features.length} features, lexicon: ${lexicon.length} terms`);
