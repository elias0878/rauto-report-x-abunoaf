import { authorizeUrl, callbackUrl, json, pendingCookie, readApp } from "../../lib/x.js";

export async function GET(request) {
  const app = await readApp(request);
  if (!app) return json({ error: "أدخل Client ID من إعدادات الأداة أولاً." }, 400);
  const { url, pending } = await authorizeUrl(app, callbackUrl(request));
  return new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store", "set-cookie": await pendingCookie(pending) } });
}
