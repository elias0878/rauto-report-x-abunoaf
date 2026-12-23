import { checkCredentials, newSessionCookie, clearedCookie } from "../lib/session.js";

const reply = (status, headers = {}) => new Response(null, { status, headers: { "cache-control": "no-store", ...headers } });

// إبطاء التخمين: 10 محاولات خاطئة لكل عنوان IP خلال 10 دقائق
const WINDOW = 10 * 60_000;
const MAX_FAILS = 10;
const fails = new Map();

export async function POST(request) {
  const ip = request.headers.get("x-real-ip") ?? "unknown";
  const prev = fails.get(ip);
  const count = prev && prev.until > Date.now() ? prev.count : 0;
  if (count >= MAX_FAILS) return reply(429);

  const { email, password } = (await request.json().catch(() => null)) ?? {};
  if (await checkCredentials(email, password)) {
    fails.delete(ip);
    return reply(204, { "set-cookie": await newSessionCookie() });
  }
  fails.set(ip, { count: count + 1, until: Date.now() + WINDOW });
  await new Promise((r) => setTimeout(r, 800));
  return reply(401);
}

export function DELETE() {
  return reply(204, { "set-cookie": clearedCookie });
}
