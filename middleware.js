import { next, rewrite } from "@vercel/functions";
import { hasValidSession, verifyJobToken } from "./lib/session.js";

// ملفات تحتاجها صفحة الدخول وتثبيت التطبيق على الهاتف، ولا تحوي أي بيانات
const OPEN = new Set(["/login", "/api/session", "/manifest.webmanifest", "/icon.svg", "/icon-192.png", "/icon-512.png"]);

// لا يُرسل أي ملف من الأداة قبل تسجيل الدخول
export default async function middleware(request) {
  const { pathname } = new URL(request.url);
  if (OPEN.has(pathname)) return next();
  // طلبات الاستمرار الذاتي لمهام الخادم: بلا جلسة متصفح، لكن برمز موقّع لا يعرفه إلا الخادم
  if (pathname === "/api/sync/job" && request.headers.get("x-job-token")) {
    const id = new URL(request.url).searchParams.get("id");
    if (id && (await verifyJobToken(id, request.headers.get("x-job-token")))) return next();
  }
  if (await hasValidSession(request.headers.get("cookie"))) return next();
  // ملف الإضافة أيضاً، حتى لا تُحفظ صفحة الدخول باسم ‎.xpi‎ إذا انتهت الجلسة
  if (pathname.startsWith("/assets/") || pathname.startsWith("/extension.")) return new Response(null, { status: 401, headers: { "cache-control": "no-store" } });
  if (pathname.startsWith("/api/")) return Response.json({ error: "انتهت جلستك في الأداة.", code: "app_session" }, { status: 401, headers: { "cache-control": "no-store" } });
  return rewrite(new URL("/login", request.url), { headers: { "cache-control": "no-store" } });
}
