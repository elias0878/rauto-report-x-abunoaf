// ربط حساب X عبر OAuth 2.0 (PKCE). الرموز مشفّرة في كوكي لا يقرؤه JavaScript، ومدته تتجدد مع كل زيارة.
// لا يُحذف الكوكي إلا بطلب DELETE من زر «إزالة الحساب»، حتى إذا رفض X تجديد الجلسة.
const AUTH = process.env.X_AUTH_BASE || "https://x.com";
const API = process.env.X_API_BASE || "https://api.x.com";
export const SCOPES = "tweet.read users.read offline.access";
const SESSION = "xrd_x";
const APP = "xrd_x_app";
const PENDING = "xrd_x_pending";
const FOREVER = 400 * 86400; // أقصى مدة تسمح بها المتصفحات

const enc = new TextEncoder();
const b64 = (bytes) => Buffer.from(bytes).toString("base64url");

async function key() {
  if (!process.env.SESSION_SECRET) throw new Error("Missing SESSION_SECRET");
  const raw = await crypto.subtle.digest("SHA-256", enc.encode(`x-account|${process.env.SESSION_SECRET}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
export async function seal(value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), enc.encode(JSON.stringify(value)));
  return `${b64(iv)}.${b64(new Uint8Array(data))}`;
}
export async function unseal(text) {
  const [iv, data] = (text ?? "").split(".");
  if (!iv || !data) return null;
  try {
    const raw = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(iv, "base64url") }, await key(), Buffer.from(data, "base64url"));
    return JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return null;
  }
}

const readCookie = (request, name) =>
  (request.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
// المسار /api لتصل الجلسة أيضاً إلى مهام الخادم على ‎/api/sync/job‎ التي تختمها لاستكمال X API بعد مغادرة المستخدم
const cookie = (name, value, maxAge) => `${name}=${value}; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;

export const readSession = (request) => unseal(readCookie(request, SESSION));
export const sessionCookie = async (session) => cookie(SESSION, await seal(session), FOREVER);
export const clearSession = cookie(SESSION, "", 0);
export const readPending = (request) => unseal(readCookie(request, PENDING));
export const pendingCookie = async (value) => cookie(PENDING, await seal(value), 600);
export const clearPending = cookie(PENDING, "", 0);

/** بيانات تطبيق المطوّر: من متغيرات البيئة، أو ما أدخله المستخدم في الإعدادات. */
export async function readApp(request) {
  if (process.env.X_CLIENT_ID) return { id: process.env.X_CLIENT_ID, secret: process.env.X_CLIENT_SECRET || "", source: "env" };
  const saved = await unseal(readCookie(request, APP));
  return saved?.id ? { ...saved, source: "user" } : null;
}
export const appCookie = async (app) => cookie(APP, await seal(app), FOREVER);
export const clearApp = cookie(APP, "", 0);

export const callbackUrl = (request) => {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  return `${proto}://${host}/api/x/callback`;
};

export async function authorizeUrl(app, redirectUri) {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(32)));
  const state = b64(crypto.getRandomValues(new Uint8Array(16)));
  const challenge = b64(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(verifier))));
  const url = new URL("/i/oauth2/authorize", AUTH);
  url.search = new URLSearchParams({ response_type: "code", client_id: app.id, redirect_uri: redirectUri, scope: SCOPES, state, code_challenge: challenge, code_challenge_method: "S256" });
  return { url: String(url), pending: { state, verifier, redirectUri } };
}

export class XError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function tokenCall(app, params, path = "/2/oauth2/token") {
  const headers = { "content-type": "application/x-www-form-urlencoded" };
  // تطبيق Web App سرّي ويستخدم Basic، أما Native App فيرسل client_id في الطلب
  if (app.secret) headers.authorization = `Basic ${Buffer.from(`${encodeURIComponent(app.id)}:${encodeURIComponent(app.secret)}`).toString("base64")}`;
  const res = await fetch(new URL(path, API), { method: "POST", headers, body: new URLSearchParams({ ...params, client_id: app.id }), signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new XError(data.error_description || data.error || `X أعاد الخطأ ${res.status}`, res.status, data.error);
  return data;
}
const withTokens = (session, t) => ({ ...session, access: t.access_token, refresh: t.refresh_token ?? session.refresh, expiresAt: Date.now() + (t.expires_in ?? 7200) * 1000, needsReconnect: false });
export const exchangeCode = async (app, code, pending) =>
  withTokens({}, await tokenCall(app, { grant_type: "authorization_code", code, redirect_uri: pending.redirectUri, code_verifier: pending.verifier }));
export const refreshSession = async (app, session) => withTokens(session, await tokenCall(app, { grant_type: "refresh_token", refresh_token: session.refresh }));
export const revoke = (app, session) => tokenCall(app, { token: session.refresh || session.access, token_type_hint: session.refresh ? "refresh_token" : "access_token" }, "/2/oauth2/revoke");

export async function xGet(path, params, token) {
  const url = new URL(path, API);
  url.search = new URLSearchParams(params);
  const res = await fetch(url, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  const detail = data.detail || data.title || data.errors?.[0]?.message || "";
  if (res.status === 401) throw new XError("انتهت صلاحية الدخول إلى X.", 401, "x_expired");
  if (res.status === 402) throw new XError("رصيد X API في حسابك المطوّر لا يكفي. أضف رصيداً من console.x.com.", 402, "x_credits");
  if (res.status === 403) throw new XError(`X رفض الطلب: ${detail || "تحقق من صلاحيات التطبيق"}`, 403, "x_forbidden");
  if (res.status === 429) throw new XError("تجاوزت حد طلبات X API. انتظر ربع ساعة ثم أعد المحاولة.", 429, "x_rate");
  throw new XError(detail || `X أعاد الخطأ ${res.status}`, res.status, "x_error");
}

export const TWEET_FIELDS = {
  "tweet.fields": "created_at,public_metrics,lang,possibly_sensitive,referenced_tweets,in_reply_to_user_id,note_tweet",
  expansions: "author_id,attachments.media_keys,referenced_tweets.id,referenced_tweets.id.author_id,in_reply_to_user_id",
  "user.fields": "name,username,profile_image_url",
  "media.fields": "url,preview_image_url,type,variants",
};

/** يحوّل رد X API إلى صيغة fxtwitter التي تفهمها الواجهة. */
export function toResults(data) {
  const users = new Map((data.includes?.users ?? []).map((u) => [u.id, u]));
  const tweets = new Map((data.includes?.tweets ?? []).map((t) => [t.id, t]));
  const media = new Map((data.includes?.media ?? []).map((m) => [m.media_key, m]));
  const author = (id) => {
    const u = users.get(id);
    return u && { screen_name: u.username, name: u.name, avatar_url: u.profile_image_url ?? "" };
  };
  const convert = (t) => ({
    id: t.id,
    text: t.note_tweet?.text ?? t.text ?? "",
    created_timestamp: t.created_at ? Math.floor(Date.parse(t.created_at) / 1000) : 0,
    author: author(t.author_id),
    likes: t.public_metrics?.like_count,
    reposts: t.public_metrics?.retweet_count,
    replies: t.public_metrics?.reply_count,
    quotes: t.public_metrics?.quote_count,
    views: t.public_metrics?.impression_count,
    lang: t.lang,
    possibly_sensitive: t.possibly_sensitive,
    media: {
      all: (t.attachments?.media_keys ?? [])
        .map((k) => media.get(k))
        .filter(Boolean)
        .map((m) => ({
          type: m.type === "animated_gif" ? "gif" : m.type,
          url: m.url ?? (m.variants ?? []).filter((v) => v.bit_rate !== undefined).sort((a, b) => b.bit_rate - a.bit_rate)[0]?.url ?? m.preview_image_url,
          thumbnail_url: m.preview_image_url,
        })),
    },
  });
  return (data.data ?? []).map((t) => {
    const ref = (type) => t.referenced_tweets?.find((r) => r.type === type)?.id;
    const repost = tweets.get(ref("retweeted"));
    // إعادة النشر تُعرض بصاحبها الأصلي كما يفعل fxtwitter
    if (repost && author(repost.author_id)) return { ...convert(repost), reposted_by: author(t.author_id) };
    const out = convert(t);
    const parent = author(t.in_reply_to_user_id);
    if (parent) out.replying_to = { screen_name: parent.screen_name, status: ref("replied_to") ?? "" };
    const quoted = tweets.get(ref("quoted"));
    if (quoted && author(quoted.author_id)) out.quote = { author: author(quoted.author_id), text: quoted.text, url: `https://x.com/${author(quoted.author_id).screen_name}/status/${quoted.id}` };
    return out;
  });
}

export const json = (body, status = 200, cookies = []) => {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(JSON.stringify(body), { status, headers });
};
export const failure = (e) => json({ error: e instanceof XError ? e.message : "تعذّر الاتصال بـ X. أعد المحاولة بعد قليل.", code: e.code ?? "x_error" }, e instanceof XError && e.status >= 400 ? e.status : 502);

/** رمز الوصول من حساب المستخدم، وإلا فمن X_BEARER_TOKEN إن وُضع على الخادم. */
export async function accessToken(request) {
  const session = await readSession(request);
  if (session?.access) {
    if (session.needsReconnect || session.expiresAt < Date.now()) throw new XError("انتهت صلاحية الدخول إلى X. أعد ربط الحساب من الإعدادات.", 401, "x_expired");
    return session.access;
  }
  if (process.env.X_BEARER_TOKEN) return process.env.X_BEARER_TOKEN;
  throw new XError("اربط حساب X من الإعدادات أولاً.", 401, "x_missing");
}
