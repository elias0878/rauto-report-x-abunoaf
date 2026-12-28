import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS } from "../../src/lib/filters";
import { mergePayloads, type SyncPayload } from "../../src/lib/syncmerge";
import type { CaseFile, Decision, LogEntry } from "../../src/lib/types";

const base = (): SyncPayload => ({
  settings: { blur: true, custom: [], ignore: [], learn: true, contact: { email: "", name: "" } },
  draft: { categoryId: "", variantId: "", handle: "", details: {}, perReport: 5 },
  filters: { ...DEFAULT_FILTERS },
  log: [],
  decisions: [],
  reviews: [],
  cases: [],
  xBrowser: null,
});
const log = (id: string, date: number): LogEntry => ({ id, date, categoryId: "abuse", handle: "h", tweetIds: [], links: [], method: "form" } as LogEntry);
const decision = (id: string, at: number, verdict: "violation" | "safe"): Decision => ({ id, verdict, category: null, terms: [], text: "", at }) as Decision;
const kase = (id: string, updatedAt: number): CaseFile => ({ id, title: id, note: "", accounts: [], posts: [], createdAt: 0, updatedAt }) as CaseFile;

describe("دمج مزامنة الحساب", () => {
  it("بلا نسخة خادم يبقي المحلي كما هو", () => {
    const local = base();
    expect(mergePayloads(null, local)).toBe(local);
  });

  it("المحلي يكسب الحقول البسيطة والخادم يملأ الفارغ", () => {
    const server = base();
    server.settings.contact = { email: "a@b.c", name: "خادم" };
    server.draft = { categoryId: "abuse", variantId: "", handle: "srv", details: { x: "1" }, perReport: 50 };
    const local = base();
    local.settings.blur = false;
    local.draft.handle = "me";
    const m = mergePayloads(server, local);
    expect(m.settings.blur).toBe(false);
    expect(m.settings.contact.email).toBe("a@b.c");
    expect(m.draft.categoryId).toBe("abuse");
    expect(m.draft.handle).toBe("me");
    expect(m.draft.details.x).toBe("1");
  });

  it("قيم الجهاز الجديد الافتراضية لا تدهس المحفوظ على الخادم", () => {
    const server = base();
    server.settings.blur = false;
    server.settings.learn = false;
    server.draft.perReport = 50;
    server.filters = { ...DEFAULT_FILTERS, query: "كلب", sort: "score" };
    const m = mergePayloads(server, base());
    expect(m.settings.blur).toBe(false);
    expect(m.settings.learn).toBe(false);
    expect(m.draft.perReport).toBe(50);
    expect(m.filters.query).toBe("كلب");
    expect(m.filters.sort).toBe("score");
  });

  it("القوائم تتوحد بالمعرف والأحدث يكسب التعارض", () => {
    const server = base();
    server.log = [log("1", 10), log("2", 20)];
    server.decisions = [decision("p1", 100, "safe"), decision("p2", 5, "violation")];
    server.cases = [kase("c1", 7)];
    server.settings.custom = [{ term: "كلب", category: "abuse", score: 10 } as SyncPayload["settings"]["custom"][number]];
    server.xBrowser = { handle: "old", at: 10, by: "manual" };
    const local = base();
    local.log = [log("2", 20), log("3", 30)];
    local.decisions = [decision("p1", 200, "violation")];
    local.cases = [kase("c1", 9), kase("c2", 1)];
    local.settings.custom = [{ term: "كلب", category: "abuse", score: 10 } as SyncPayload["settings"]["custom"][number], { term: "قتل", category: "violent", score: 8 } as SyncPayload["settings"]["custom"][number]];
    local.xBrowser = { handle: "new", at: 20, by: "extension" };
    const m = mergePayloads(server, local);
    expect(m.log.map((e) => e.id)).toEqual(["3", "2", "1"]);
    expect(m.decisions.find((d) => d.id === "p1")?.verdict).toBe("violation");
    expect(m.decisions.find((d) => d.id === "p2")?.verdict).toBe("violation");
    expect(m.cases).toHaveLength(2);
    expect(m.cases.find((c) => c.id === "c1")?.updatedAt).toBe(9);
    expect(m.settings.custom).toHaveLength(2);
    expect(m.xBrowser?.handle).toBe("new");
  });
});
