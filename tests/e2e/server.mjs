// يحاكي Vercel محلياً: middleware ثم دوال api ثم ملفات dist، مع خادم X وبوابة ذكاء وهميين.
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { Readable } from "node:stream";
import { brotliCompressSync, constants } from "node:zlib";

const PORT = Number(process.env.PORT || 4173);
const MOCK = PORT + 1;
Object.assign(process.env, {
  AUTH_EMAIL: "test@example.com",
  AUTH_PASSWORD: "pass-123",
  SESSION_SECRET: "local-secret",
  X_AUTH_BASE: `http://localhost:${MOCK}`,
  X_API_BASE: `http://localhost:${MOCK}`,
  AI_GATEWAY_BASE: `http://localhost:${MOCK}/v1`,
  AI_GATEWAY_API_KEY: "mock",
  AI_REVIEW_MODELS: "mock/fails,mock/works",
  XRD_MEMORY_STORE: "1",
  FX_API_BASE: `http://localhost:${MOCK}`,
});
const root = new URL("../../", import.meta.url).pathname;
const { default: middleware } = await import(`${root}middleware.js`);
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".zip": "application/zip", ".webmanifest": "application/manifest+json" };
const cache = new Map();

async function toRequest(req) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return new Request(`http://localhost:${PORT}${req.url}`, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
}
function send(res, response) {
  const headers = {};
  response.headers.forEach((v, k) => k !== "set-cookie" && (headers[k] = v));
  // المتصفح يقبل Secure على localhost
  const cookies = response.headers.getSetCookie();
  if (cookies.length) headers["set-cookie"] = cookies;
  res.writeHead(response.status, headers);
  if (response.body) Readable.fromWeb(response.body).pipe(res);
  else res.end();
}

createServer(async (req, res) => {
  try {
    const request = await toRequest(req);
    const gate = await middleware(request.clone());
    let path = new URL(request.url).pathname;
    const rewrite = gate.headers.get("x-middleware-rewrite");
    if (rewrite) path = new URL(rewrite).pathname;
    else if (gate.headers.get("x-middleware-next") !== "1") return send(res, gate);
    if (path.startsWith("/api/")) {
      const file = `${root}${path.slice(1)}.js`;
      if (!existsSync(file)) return send(res, new Response("not found", { status: 404 }));
      const mod = await import(file);
      const handler = mod[req.method];
      return send(res, handler ? await handler(request) : new Response(null, { status: 405 }));
    }
    let file = join(root, "dist", path === "/" ? "index.html" : path);
    if (!existsSync(file) && existsSync(`${file}.html`)) file += ".html";
    if (!existsSync(file) || !statSync(file).isFile()) return send(res, new Response("not found", { status: 404 }));
    const type = TYPES[extname(file)] ?? "application/octet-stream";
    if (!/text|json|javascript|svg/.test(type)) return (res.writeHead(200, { "content-type": type }), createReadStream(file).pipe(res));
    if (!cache.has(file)) cache.set(file, brotliCompressSync(readFileSync(file), { params: { [constants.BROTLI_PARAM_QUALITY]: 5 } }));
    res.writeHead(200, { "content-type": type, "content-encoding": "br" });
    res.end(cache.get(file));
  } catch (e) {
    console.error(e);
    res.writeHead(500).end(String(e));
  }
}).listen(PORT, () => console.log(`http://localhost:${PORT}`));

// ——— X وبوابة الذكاء الوهميان ———
let refreshCount = 0;
// حالة fxtwitter الوهمي لمهام الخادم، يتحكم بها run.py عبر ‎/__fxctl‎
const fxctl = { pages: 3, gone: new Set(), new: 0, down: false, delay: 0, flaky: {} };
const BAD = { 3: "يا كلب يا حقير انت وامك", 7: "بقتلك يا كلب والله لأذبحك", 12: "يا حمار يا غبي يا تافه", 21: "يا كلب يا حقير انت وامك" };
const rawFx = (i, h = "alpha", extra = {}) => ({
  type: "status", id: String(2n * 10n ** 18n - BigInt(i)), text: BAD[i] ?? `صباح الخير هذا منشور عادي رقم ${i}`,
  created_timestamp: 1790000000 - i * 600, author: { screen_name: h, name: `حساب ${h}`, avatar_url: "" },
  likes: i, reposts: 7, replies: 2, quotes: 0, views: 900 + i, lang: "ar", possibly_sensitive: false, media: {}, ...extra,
});
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${MOCK}`);
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks).toString();
  const json = (data, status = 200) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(data));
  if (url.pathname === "/i/oauth2/authorize") {
    const back = new URL(url.searchParams.get("redirect_uri"));
    back.search = new URLSearchParams({ code: "CODE", state: url.searchParams.get("state") });
    return res.writeHead(200, { "content-type": "text/html", "cross-origin-opener-policy": "same-origin" }).end(`<a id="ok" href="${back}">Authorize app</a>`);
  }
  if (url.pathname === "/2/oauth2/token") {
    const p = new URLSearchParams(body);
    if (p.get("grant_type") === "refresh_token") refreshCount++;
    return json({ access_token: `access-${refreshCount}`, refresh_token: `refresh-${refreshCount}`, expires_in: p.get("grant_type") === "refresh_token" ? 7200 : 60 });
  }
  if (url.pathname === "/2/oauth2/revoke") return json({ revoked: true });
  if (url.pathname === "/2/users/me") return json({ data: { id: "7", username: "mylinked", name: "حسابي" } });
  if (url.pathname === "/2/tweets/search/recent")
    return json({ data: [{ id: "900", text: `نتيجة عن ${url.searchParams.get("query")} [${req.headers.authorization}]`, author_id: "1", created_at: new Date().toISOString(), public_metrics: {} }], includes: { users: [{ id: "1", username: "found", name: "وجدته" }] }, meta: {} });
  if (url.pathname === "/v1/chat/completions") {
    const r = JSON.parse(body);
    if (r.model === "mock/fails") return json({ error: { message: "not available" } }, 404);
    const posts = JSON.parse(r.messages[1].content);
    return json({ choices: [{ message: { content: JSON.stringify({ results: posts.map((p) => ({ n: p.n, verdict: /كلب|قتل/.test(p.text) ? "violation" : "safe", category: "abuse", confidence: 90, reason: "سبب تجريبي" })) }) } }] });
  }
  if (url.pathname === "/__fxctl") {
    const q = url.searchParams;
    if (q.has("pages")) fxctl.pages = Number(q.get("pages"));
    if (q.has("gone")) fxctl.gone = new Set((q.get("gone") || "").split(",").filter(Boolean).map(Number));
    if (q.has("new")) fxctl.new = Number(q.get("new"));
    if (q.has("down")) fxctl.down = q.get("down") === "1";
    if (q.has("delay")) fxctl.delay = Number(q.get("delay"));
    return json({ ok: true });
  }
  if (url.pathname === "/2/search") return json({ code: 503 }, 503);
  const prof = url.pathname.match(/^\/2\/profile\/(\w+)$/);
  if (prof) {
    const h = prof[1];
    if (h === "ghost" || h === "flaky") return json({ code: 404 }, 404);
    return json({ code: 200, user: { screen_name: h, name: `حساب ${h}`, description: "نبذة", followers: 1500, following: 3, statuses: 9000, joined: "2020-01-01", protected: h === "locked" } });
  }
  const tl = url.pathname.match(/^\/2\/profile\/(\w+)\/(statuses|media)$/);
  if (tl) {
    const [, h, kind] = tl;
    if (fxctl.down) return json({ code: 500 }, 503);
    if (h === "locked" || h === "ghost") return json({ code: 404 }, 404);
    if (h === "flaky") {
      fxctl.flaky[h] = (fxctl.flaky[h] || 0) + 1;
      if (fxctl.flaky[h] % 2) return json({ code: 404, results: [] }, 404);
    }
    if (fxctl.delay) await new Promise((r) => setTimeout(r, fxctl.delay));
    if (kind === "media") return json({ results: h === "alpha" ? [rawFx(5, h, { media: { all: [{ type: "photo", url: "https://pbs.twimg.com/a.jpg?name=orig" }] } })] : [], cursor: { bottom: null } });
    const page = Number(url.searchParams.get("cursor") || 0);
    const shift = h === "beta" ? 5000 : 0;
    let rows = [];
    for (let i = page * 100; i < page * 100 + 100; i++) if (!fxctl.gone.has(i)) rows.push(rawFx(i + shift, h));
    if (page === 0) rows = [...Array.from({ length: fxctl.new }, (_, j) => rawFx(-1 - j, h, { text: `جديد ${j}` })), ...rows];
    return json({ results: rows, cursor: { bottom: page + 1 < fxctl.pages ? String(page + 1) : null } });
  }
  json({}, 404);
}).listen(MOCK);
