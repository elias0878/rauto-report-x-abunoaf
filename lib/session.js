// جلسة الدخول: كوكي موقّع على الخادم، ولا يصل للمتصفح أي أثر لكلمة المرور.
// تغيير AUTH_PASSWORD يُبطل كل الجلسات القديمة تلقائياً.
const COOKIE = "abn_session";
const DAYS = 30;
const enc = new TextEncoder();

async function hmac(message) {
  const { AUTH_EMAIL, AUTH_PASSWORD, SESSION_SECRET } = process.env;
  if (!AUTH_EMAIL || !AUTH_PASSWORD || !SESSION_SECRET) throw new Error("Missing AUTH_EMAIL, AUTH_PASSWORD or SESSION_SECRET");
  const key = await crypto.subtle.importKey("raw", enc.encode(`${SESSION_SECRET}|${AUTH_PASSWORD}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

// مقارنة بزمن ثابت
function same(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function checkCredentials(email, password) {
  const line = (e, p) => `login|${String(e ?? "").trim().toLowerCase()}|${String(p ?? "").trim()}`;
  return same(await hmac(line(email, password)), await hmac(line(process.env.AUTH_EMAIL, process.env.AUTH_PASSWORD)));
}

export async function newSessionCookie() {
  const expires = Date.now() + DAYS * 864e5;
  return `${COOKIE}=${expires}.${await hmac(`session|${expires}`)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${DAYS * 86400}`;
}

export const clearedCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

/** رمز استمرار مهمة خادم: يستطيع الخادم وحده توليده، فيسمح الـmiddleware بطلبات الاستمرار الذاتي للمهام دون كوكي جلسة. */
export async function jobToken(id) {
  return hmac(`job-continue|${id}`);
}

export async function verifyJobToken(id, token) {
  if (!id || !token) return false;
  try {
    return same(String(token), await hmac(`job-continue|${id}`));
  } catch {
    return false;
  }
}

export async function hasValidSession(cookieHeader) {
  const m = (cookieHeader ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d+)\\.([0-9a-f]{64})(?:;|$)`));
  if (!m || Number(m[1]) < Date.now()) return false;
  return same(m[2], await hmac(`session|${m[1]}`));
}
