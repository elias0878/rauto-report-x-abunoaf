import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromVx, toPost } from "../../src/lib/api";
import { parsePostsJson, postsCsv, toHtml, toJson } from "../../src/lib/exports";
import { fillScript } from "../../src/lib/fillscript";
import { activeFilters, DEFAULT_FILTERS, filterPosts, findCopies, type FilterContext } from "../../src/lib/filters";
import { kindOf, mergePosts, parseHandle, parsePostIds } from "../../src/lib/parse";
import { batches, clampPerReport, EU_COUNTRIES, formUrl, hasPlaceholder, MAX_PER_REPORT, REPORT_CATEGORIES, reportCategory, submitSize, template } from "../../src/lib/report";
import { highlightRegex, normalizeArabic, splitKeywords } from "../../src/lib/text";
import { post } from "./helper";

const ctx: FilterContext = { reported: new Set(), analysis: new Map(), decisions: new Map(), reviews: new Map(), copies: new Map() };

describe("القراءة", () => {
  it("يقرأ اسم الحساب", () => {
    expect(parseHandle(" @NASA ")).toBe("NASA");
    expect(parseHandle("https://x.com/NASA/status/20?s=20")).toBe("NASA");
    expect(parseHandle("https://twitter.com/NASA")).toBe("NASA");
    expect(parseHandle("اسم عربي")).toBeNull();
    expect(parseHandle("this_name_is_too_long")).toBeNull();
  });
  it("يقرأ المعرّفات ويزيل المكرر", () => {
    expect(parsePostIds("https://x.com/a/status/123 https://x.com/a/status/123?x=1\n1234567890، نص 12")).toEqual(["123", "1234567890"]);
  });
  it("يحوّل منشور fxtwitter ويقبل retweets", () => {
    const p = toPost({ id: 5, text: "x", created_timestamp: 10, author: { screen_name: "B" }, retweets: 7, media: { all: [{ type: "video", url: "https://v", thumbnail_url: "https://t" }] }, replying_to: { screen_name: "c", status: "4" } }, "B")!;
    expect(p).toMatchObject({ id: "5", reposts: 7, createdAt: 10_000, owner: "b", replyTo: { handle: "c", id: "4" }, media: [{ type: "video", thumb: "https://t" }] });
    expect(toPost({ type: "tombstone", id: 1, author: { screen_name: "b" } }, null)).toBeNull();
    expect(toPost(null, null)).toBeNull();
  });
  it("يتعرف على صفحة vxtwitter الفارغة", () => {
    expect(fromVx(null)).toBeNull();
    expect(fromVx({ tweetID: "9", user_screen_name: "z", retweets: 3 })).toMatchObject({ id: "9", reposts: 3 });
  });
});

describe("النوع والدمج", () => {
  it("يفرّق بين إعادة النشر والسياق", () => {
    expect(kindOf(post({ owner: "b", repostedBy: "B" }))).toBe("repost");
    expect(kindOf(post({ owner: "b" }))).toBe("context");
    expect(kindOf(post({ owner: "a", replyTo: { handle: "c", id: "" } }))).toBe("reply");
    expect(kindOf(post())).toBe("original");
  });
  it("لا يحذف القديم، ويحفظ أول ظهور، ويحدّث الأرقام", () => {
    const old = [post({ id: "1", likes: 1, firstSeen: 5, lastSeen: 5 }), post({ id: "2", firstSeen: 5 })];
    const r = mergePosts(old, [post({ id: "1", likes: 9 }), post({ id: "3" })], 100);
    expect(r.added).toBe(1);
    expect(r.list).toHaveLength(3);
    expect(r.list.find((p) => p.id === "1")).toMatchObject({ likes: 9, firstSeen: 5, lastSeen: 100 });
    expect(r.changed.map((p) => p.id)).toEqual(["1", "3"]);
  });
});

describe("الفلاتر", () => {
  it("يبحث رغم اختلاف الكتابة", () => {
    const list = [post({ id: "1", text: "مُحَمَّد في المدينةِ" }), post({ id: "2", text: "آخر" })];
    expect(filterPosts(list, { ...DEFAULT_FILTERS, query: "محمد في المدينه" }, ctx).map((p) => p.id)).toEqual(["1"]);
    expect(filterPosts(list, { ...DEFAULT_FILTERS, keywords: "شيء، اخر" }, ctx).map((p) => p.id)).toEqual(["2"]);
  });
  it("يفلتر بالتحليل والتوفر ويرتب بالدرجة", () => {
    const list = [post({ id: "1" }), post({ id: "2", goneAt: 5 }), post({ id: "3" })];
    const a = (id: string, score: number) => [id, { id, score, level: score >= 70 ? "critical" : "low", categories: [], matched: [], model: null }] as const;
    const c = { ...ctx, analysis: new Map([a("1", 10), a("2", 90), a("3", 50)] as any) as any };
    expect(filterPosts(list, { ...DEFAULT_FILTERS, level: "flagged", sort: "score" }, c).map((p) => p.id)).toEqual(["2", "3"]);
    expect(filterPosts(list, { ...DEFAULT_FILTERS, state: "gone" }, c).map((p) => p.id)).toEqual(["2"]);
    expect(activeFilters({ ...DEFAULT_FILTERS, level: "flagged", sort: "score" })).toBe(1);
    expect(activeFilters(DEFAULT_FILTERS)).toBe(0);
  });
  it("يكشف النص المكرر بين الحسابات", () => {
    const t = "هذا نص طويل منسوخ بين حسابات مختلفة في الحملة";
    const list = [post({ id: "1", text: t }), post({ id: "2", text: `${t} https://t.co/z`, author: { handle: "b", name: "", avatar: "" } }), post({ id: "3", text: "قصير" }), post({ id: "4", text: "قصير", author: { handle: "b", name: "", avatar: "" } })];
    expect([...findCopies(list).keys()]).toEqual(["1", "2"]);
  });
});

describe("النص", () => {
  it("يوحّد ويبرز التاء المربوطة", () => {
    expect(normalizeArabic("أُسْرَةٌ")).toBe("اسره");
    expect("مدرسة كبيرة".split(highlightRegex(["مدرسه"])!)[1]).toBe("مدرسة");
    expect(highlightRegex([])).toBeNull();
    expect(splitKeywords("أ، ب\nج,, ")).toEqual(["أ", "ب", "ج"]);
  });
});

describe("التصدير والاستيراد", () => {
  it("يستعيد ما صدّره", () => {
    const list = [post({ id: "77", url: "https://x.com/a/status/77", goneAt: 5, firstSeen: 2 })];
    expect(parsePostsJson(toJson(list))[0]).toMatchObject({ id: "77", goneAt: 5, firstSeen: 2, author: { handle: "a" } });
  });
  it("يقبل ملف المحلل القديم ويرفض غيره", () => {
    expect(parsePostsJson('[{"url":"https://x.com/abc/status/55","text":"t","score":3}]')[0]).toMatchObject({ id: "55", author: { handle: "abc" } });
    expect(() => parsePostsJson('{"a":1}')).toThrow();
  });
  it("يمنع معادلات CSV ويهرب HTML", () => {
    expect(postsCsv([post({ text: '=1+1"' })], new Map())).toContain(`"'=1+1"""`);
    expect(toHtml([post({ text: "<script>" })], "ملف")).toContain("&lt;script&gt;");
  });
});

describe("البلاغ", () => {
  it("يقسم الروابط حسب حد النموذج", () => {
    expect(batches([1, 2, 3, 4, 5, 6, 7], 5)).toEqual([[1, 2, 3, 4, 5], [6, 7]]);
    expect(batches([1, 2], 0)).toEqual([[1, 2]]);
    expect(batches([], 5)).toEqual([]);
  });
  it("يبني رابط النموذج والقالب", () => {
    const c = reportCategory("abuse")!;
    expect(formUrl(c, "me")).toBe("https://help.x.com/en/forms/safety-and-sensitive-content/abuse/me");
    // القوالب الجاهزة كاملة وقوية لكل فئة، وقابلة للتعديل، ولا يتبقى فيها قوسان يُملآن
    for (const cat of REPORT_CATEGORIES) {
      for (const lang of ["ar", "en"] as const) {
        const t = template(cat, lang, "someone", { count: 7, when: "2026-01-01 إلى 2026-02-01", kind: "Contact Information (such as personal email address or phone number)", reason: "Cyber violence", country: "Germany", sub: "Cyber harassment" });
        expect(t.length).toBeLessThanOrEqual(240); // X لا يقبل في خانة التفاصيل أكثر من ~240 حرفاً
        expect(t.length).toBeGreaterThan(50);
        expect(hasPlaceholder(t)).toBe(false);
      }
      expect(template(cat, "ar", "someone")).toContain("someone");
    }
    expect(hasPlaceholder("اكتب هنا [وصفك]")).toBe(true);
    expect(hasPlaceholder("وصفي")).toBe(false);
  });
  it("نموذج DSA الأوروبي بكل خياراته", () => {
    const dsa = reportCategory("dsa")!;
    expect(dsa.eu).toBe(true);
    expect(formUrl(dsa, "")).toContain("dsa/report?content_type=post");
    expect(EU_COUNTRIES).toHaveLength(28);
    expect(EU_COUNTRIES[0]).toEqual(["Austria", "النمسا"]);
    const country = dsa.selects!.find((x) => x.id === "country")!;
    const reason = dsa.selects!.find((x) => x.id === "reason")!;
    expect(country.options).toHaveLength(28);
    expect(reason.options).toHaveLength(15);
    expect(reason.required).toBe(true);
    expect(country.required).toBe(true);
    for (const [value] of reason.options) {
      const subs = dsa.subcategories![value];
      expect(subs?.length).toBeGreaterThan(0);
      expect(subs).toContain("Other");
    }
    expect(reportCategory("cse")!.limit).toBe(300);
    expect(reportCategory("copyright")!.variants?.map((v) => v.id)).toEqual(["owner", "rep", "none"]);
    expect(reportCategory("copyright")!.selects![0].options.map(([v]) => v)).toContain("Text");
  });
  it("عدد تغريدات البلاغ حتى 1000 مع احترام حد نموذج X", () => {
    expect(MAX_PER_REPORT).toBe(1000);
    expect(clampPerReport(0)).toBe(5);
    expect(clampPerReport(5000)).toBe(1000);
    // العدد اليدوي يُحترم كما هو في إرسال واحد، ولا يُفرض حد النموذج المعلن عليه
    expect(submitSize(reportCategory("abuse")!, 1000)).toBe(1000);
    expect(submitSize(reportCategory("abuse")!, 2)).toBe(2);
    expect(submitSize(reportCategory("dsa")!, 1000)).toBe(1000);
    expect(submitSize(reportCategory("cse")!, 1000)).toBe(1000);
    expect(Math.ceil(1000 / submitSize(reportCategory("abuse")!, 1000))).toBe(1);
    expect(batches(Array.from({ length: 120 }, (_, i) => i), submitSize(reportCategory("abuse")!, 50)).map((b) => b.length)).toEqual([50, 50, 20]);
    expect(batches([1, 2, 3], submitSize(reportCategory("cse")!, 1000))).toEqual([[1, 2, 3]]);
  });
  it("كل إقرار تطلبه الفئات معروف في محرّك التعبئة", () => {
    const engine = readFileSync(new URL("../../src/fill/fill.js", import.meta.url), "utf8");
    for (const c of REPORT_CATEGORIES.flatMap((c) => c.consents ?? [])) expect(engine).toMatch(new RegExp(`\\b${c.id}: /`));
  });
  it("سكربت الـConsole صالح ويعبّئ فقط", () => {
    const s = fillScript({ username: "a", links: ["https://x.com/a/status/1"], details: 'نص "مقتبس"' });
    expect(() => new Function(s)).not.toThrow();
    expect(s).toContain("X.fill(");
    expect(s).not.toMatch(/X\.submit|requestSubmit/);
  });
});
