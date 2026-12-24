import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Engine } from "../../src/analyzer/engine";

const json = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), "utf8"));
const model = json("../../src/generated/model.json");
const lexicon = json("../../src/generated/lexicon.json");
const { neutral, violating } = json("../fixtures/samples.json") as { neutral: string[]; violating: string[] };
const engine = new Engine(model, lexicon);
const score = (t: string) => engine.analyze("1", t).score;

describe("المحلل", () => {
  it.each(neutral)("محايد: %s", (t) => expect(score(t)).toBeLessThan(22));
  it.each(violating)("مخالف: %s", (t) => expect(score(t)).toBeGreaterThanOrEqual(45));

  it("يتجاهل التشكيل والتطويل والهمزات", () => {
    expect(score("يا كـــلب يا حقـيـر")).toBeGreaterThanOrEqual(45);
    expect(score("يَا كَلْب يا حقير")).toBeGreaterThanOrEqual(45);
  });
  it("يعطي أسباباً قابلة للإبراز", () => {
    const a = engine.analyze("9", "بقتلك يا كلب");
    expect(a.id).toBe("9");
    expect(a.categories.map((c) => c.id)).toContain("violence");
    expect(a.matched.length).toBeGreaterThan(0);
  });
  it("يحترم كلمات المستخدم والتجاهل والأوزان", () => {
    const e = new Engine(null, [], { custom: [{ term: "بطاطس", category: "custom", score: 60 }] });
    expect(e.analyze("1", "أحب البطاطس").score).toBe(60);
    e.configure({ custom: [{ term: "بطاطس", category: "custom", score: 60 }], ignore: ["بطاطس"] });
    expect(e.analyze("1", "أحب البطاطس").score).toBe(0);
    e.configure({ custom: [{ term: "بطاطس", category: "custom", score: 60 }], weights: { "custom:بطاطس": 0.5 } });
    expect(e.analyze("1", "أحب البطاطس").score).toBe(30);
  });
  it("يلتقط عبارات اللهجات المختلفة", () => {
    for (const t of [
      "غادي نقتلك يا ولد القحبه",
      "با اقتلك والله العظيم",
      "ابي اذبحك يا كلب",
      "اشتي اموت خلاص ما لي خلق اعيش",
      "عايز اموت واخلص",
      "عندي صورك لو ما حولتي بنشرها عند اهلك",
      "ya kalb ya sharmouta",
      "سكس مع اطفال قذرين",
      "بنشر صورك عند اهلك لو ما دفعتي",
    ])
      expect(score(t), t).toBeGreaterThanOrEqual(45);
    for (const t of ["اشتي اروح السوق واشتري خبز", "غادي نمشي للسوق بعدين", "عايز اكل مصري", "ابي اذبح خروف في العيد واوزع لحمه"])
      expect(score(t), t).toBeLessThan(22);
  });
  it("لا يتعطل مع نص فارغ أو رموز تعبيرية", () => {
    expect(score("")).toBe(0);
    expect(score("😀😀 https://t.co/x @someone")).toBe(0);
  });
  it("يحلل 2000 منشور في أقل من ثانيتين", () => {
    const texts = Array.from({ length: 2000 }, (_, i) => `${[...neutral, ...violating][i % 30]} رقم ${i} ومعها كلام إضافي لتطويل النص قليلاً`);
    const t = performance.now();
    for (const x of texts) engine.analyze("1", x);
    expect(performance.now() - t).toBeLessThan(2000);
  });
});
