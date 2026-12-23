import { next, rewrite } from "@vercel/functions";
import { hasValidSession } from "./lib/session.js";

// لا يُرسل أي ملف من الأداة قبل تسجيل الدخول
export default async function middleware(request) {
  const { pathname } = new URL(request.url);
  if (pathname === "/login" || pathname === "/api/session") return next();
  if (await hasValidSession(request.headers.get("cookie"))) return next();
  return rewrite(new URL("/login", request.url));
}
