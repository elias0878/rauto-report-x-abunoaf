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
  json({}, 404);
}).listen(MOCK);
