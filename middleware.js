import { next, rewrite } from "@vercel/functions";
import { hasValidSession } from "./lib/session.js";

// ملفات تحتاجها صفحة الدخول وتثبيت التطبيق على الهاتف، ولا تحوي أي بيانات
const OPEN = new Set(["/login", "/api/session", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"]);

// لا يُرسل أي ملف من الأداة قبل تسجيل الدخول
export default async function middleware(request) {
  const { pathname } = new URL(request.url);
  if (OPEN.has(pathname)) return next();
  if (await hasValidSession(request.headers.get("cookie"))) return next();
  // ملف الإضافة أيضاً، حتى لا تُحفظ صفحة الدخول باسم ‎.xpi‎ إذا انتهت الجلسة
  if (pathname.startsWith("/assets/") || pathname.startsWith("/extension.")) return new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
  if (pathname.startsWith("/api/")) return Response.json({ error: "انتهت جلستك في الأداة.", code: "app_session" }, { status: 401, headers: { "cache-control": "no-store" } });
  return rewrite(new URL("/login", request.url), { headers: { "cache-control": "no-store" } });
}
