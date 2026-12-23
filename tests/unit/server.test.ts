import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error ملفات الخادم JavaScript
import * as x from "../../lib/x.js";
// @ts-expect-error
import { GET as callback } from "../../api/x/callback.js";
// @ts-expect-error
import { GET as login } from "../../api/x/login.js";
// @ts-expect-error
import * as session from "../../api/x/session.js";
// @ts-expect-error
import { GET as search } from "../../api/x/search.js";
// @ts-expect-error
import { parseReply, POST as review } from "../../api/review.js";

const jar = new Map<string, string>();
const req = (path: string, init: RequestInit = {}) => new Request(`https://app.test${path}`, { ...init, headers: { ...(init.headers as object), cookie: [...jar].map(([k, v]) => `${k}=${v}`).join("; ") } });
const keep = (res: Response) => {
  for (const c of res.headers.getSetCookie()) {
    const [, name, value] = c.match(/^([^=]+)=([^;]*)/)!;
    if (/Max-Age=0/.test(c)) jar.delete(name);
    else jar.set(name, value);
  }
  return res;
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

beforeEach(() => {
  jar.clear();
  vi.stubEnv("SESSION_SECRET", "test-secret");
  vi.stubEnv("X_CLIENT_ID", "");
  vi.stubEnv("X_BEARER_TOKEN", "");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const link = async () => {
  keep(await session.PUT(req("/api/x/session", { method: "PUT", body: JSON.stringify({ clientId: "client-id-123" }) })));
  const res = keep(await login(req("/api/x/login")));
  const url = new URL(res.headers.get("location")!);
  const calls: [string, RequestInit?][] = [];
  vi.stubGlobal("fetch", async (u: string | URL, init?: RequestInit) => {
    calls.push([String(u), init]);
    if (String(u).includes("/oauth2/token")) return reply({ access_token: "A1", refresh_token: "R1", expires_in: 7200 });
    return reply({ data: { id: "42", username: "tester", name: "مختبِر" } });
  });
  const back = keep(await callback(req(`/api/x/callback?code=C&state=${url.searchParams.get("state")}`)));
  return { url, back, calls };
};

describe("ربط حساب X", () => {
  it("يكمل OAuth مع PKCE ويحفظ الجلسة مشفّرة", async () => {
    const { url, back, calls } = await link();
    expect(url.origin + url.pathname).toBe("https://x.com/i/oauth2/authorize");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ response_type: "code", client_id: "client-id-123", redirect_uri: "https://app.test/api/x/callback", code_challenge_method: "S256" });
    expect(url.searchParams.get("scope")).toContain("offline.access");
    expect(back.status).toBe(200);
    const body = calls[0][1]!.body as URLSearchParams;
    const digest = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(body.get("code_verifier")!))).toString("base64url");
    expect(digest).toBe(url.searchParams.get("code_challenge"));
    expect(jar.has("xrd_x_pending")).toBe(false);
    // نبحث عن قيم طويلة: رمز من حرفين قد يظهر صدفة في نص مشفّر
    const raw = jar.get("xrd_x")!;
    const readable = raw + raw.split(".").map((p) => Buffer.from(p, "base64url").toString("latin1")).join();
    expect(readable).not.toMatch(/client-id-123|access_token|tester/);
    const cookie = back.headers.getSetCookie().find((c) => c.startsWith("xrd_x="))!;
    expect(cookie).toMatch(/HttpOnly; Secure; SameSite=Lax; Max-Age=34560000/);
    const view = await (await session.GET(req("/api/x/session"))).json();
    expect(view.account.handle).toBe("tester");
    expect(JSON.stringify(view)).not.toMatch(/A1|R1/);
  });
  it("يرفض state مختلفاً", async () => {
    keep(await session.PUT(req("/api/x/session", { method: "PUT", body: JSON.stringify({ clientId: "client-id-123" }) })));
    keep(await login(req("/api/x/login")));
    expect((await callback(req("/api/x/callback?code=C&state=other"))).status).toBe(400);
    expect(jar.has("xrd_x")).toBe(false);
  });
  it("يستبدل رمز التجديد، ويُبقي الحساب إذا رفض X التجديد", async () => {
    await link();
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      expect((init.body as URLSearchParams).get("refresh_token")).toBe("R1");
      return reply({ access_token: "A2", refresh_token: "R2", expires_in: 7200 });
    });
    keep(await session.POST(req("/api/x/session", { method: "POST" })));
    expect(await x.unseal(jar.get("xrd_x"))).toMatchObject({ access: "A2", refresh: "R2", handle: "tester" });
    vi.stubGlobal("fetch", async () => reply({ error: "invalid_grant" }, 400));
    const res = keep(await session.POST(req("/api/x/session", { method: "POST" })));
    expect(await res.json()).toMatchObject({ needsReconnect: true, account: { handle: "tester" } });
    expect(jar.has("xrd_x")).toBe(true);
  });
  it("عطل X المؤقت لا يغيّر الجلسة", async () => {
    await link();
    const before = jar.get("xrd_x");
    vi.stubGlobal("fetch", async () => reply({}, 503));
    const res = keep(await session.POST(req("/api/x/session", { method: "POST" })));
    expect(res.status).toBe(503);
    expect(jar.get("xrd_x")).toBe(before);
  });
  it("لا يحذف الحساب إلا بطلب صريح", async () => {
    await link();
    keep(await session.DELETE(req("/api/x/session", { method: "DELETE" })));
    expect(jar.has("xrd_x")).toBe(false);
  });
  it("يبحث بحساب المستخدم ويحوّل النتائج", async () => {
    await link();
    let url = new URL("https://none");
    vi.stubGlobal("fetch", async (u: URL, init: RequestInit) => {
      url = new URL(u);
      expect((init.headers as Record<string, string>).authorization).toBe("Bearer A1");
      return reply({
        data: [
          { id: "1", text: "قصير", note_tweet: { text: "النص الكامل" }, author_id: "u1", created_at: "2026-12-20T00:00:00Z", public_metrics: { like_count: 3, retweet_count: 4 }, in_reply_to_user_id: "u2", referenced_tweets: [{ type: "replied_to", id: "0" }] },
          { id: "2", text: "RT", author_id: "u1", referenced_tweets: [{ type: "retweeted", id: "9" }] },
        ],
        includes: { users: [{ id: "u1", username: "one", name: "1" }, { id: "u2", username: "two", name: "2" }], tweets: [{ id: "9", text: "أصل", author_id: "u2" }] },
        meta: { next_token: "N" },
      });
    });
    const data = await (await search(req("/api/x/search?q=" + encodeURIComponent("كلمة since:2020-01-01")))).json();
    expect(url.searchParams.get("query")).toBe("كلمة");
    expect(Date.parse(url.searchParams.get("start_time")!)).toBeGreaterThan(Date.now() - 7 * 864e5);
    expect(data.cursor).toBe("N");
    expect(data.results[0]).toMatchObject({ text: "النص الكامل", reposts: 4, replying_to: { screen_name: "two", status: "0" } });
    expect(data.results[1]).toMatchObject({ id: "9", author: { screen_name: "two" }, reposted_by: { screen_name: "one" } });
  });
  it("يطلب الربط إن لم يوجد حساب", async () => {
    const res = await search(req("/api/x/search?q=a"));
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe("x_missing");
  });
});

describe("المراجعة الذكية", () => {
  const posts = [{ id: "10", text: "a" }, { id: "11", text: "b" }];
  it("يقرأ الرد حتى مع نص حوله، ويتجاهل القيم الغريبة", () => {
    const text = 'إليك:\n```json\n{"results":[{"n":1,"verdict":"violation","category":"abuse","confidence":140,"reason":"سبب"},{"n":2,"verdict":"maybe"},{"n":7,"verdict":"safe"}]}\n```';
    expect(parseReply(text, posts)).toEqual([{ id: "10", verdict: "violation", category: "abuse", confidence: 100, reason: "سبب" }]);
  });
  it("يفشل بوضوح مع رد غير صالح", () => expect(() => parseReply("لا أستطيع", posts)).toThrow());
});

describe("رفض الحساب في بوابة الذكاء", () => {
  it("يشرح سبب الرفض ولا يجرّب بقية النماذج", async () => {
    vi.stubEnv("AI_GATEWAY_API_KEY", "k");
    let calls = 0;
    vi.stubGlobal("fetch", async () => (calls++, reply({ error: { message: "To use free AI Gateway credit, add a credit card" } }, 403)));
    const res = await review(new Request("https://app.test/api/review", { method: "POST", body: JSON.stringify({ posts: [{ id: "1", text: "نص" }] }) }));
    expect((await res.json()).error).toContain("أضف بطاقة");
    expect(calls).toBe(1);
  });
});
