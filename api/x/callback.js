import { clearPending, exchangeCode, readApp, readPending, sessionCookie, xGet } from "../../lib/x.js";

// صفحة الرجوع من X: تحفظ الجلسة، ثم تخبر نافذة الأداة وتُغلق نفسها
const page = (ok, message, cookies) => {
  const headers = new Headers({ "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  const text = message.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return new Response(
    `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ربط حساب X</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0a0f16;color:#e2e8f0;font:16px/1.8 system-ui,sans-serif;text-align:center;padding:16px}a{color:#38bdf8}</style>
<main><h1 style="font-size:20px;color:${ok ? "#4ade80" : "#fca5a5"}">${ok ? "تم ربط الحساب" : "لم يكتمل الربط"}</h1><p>${text}</p><p><a href="/#settings">العودة إلى الأداة</a></p></main>
<script>try{new BroadcastChannel("xrd-x").postMessage(${JSON.stringify({ ok })})}catch{}${ok ? "setTimeout(()=>{close();setTimeout(()=>location.replace('/#settings'),300)},700)" : ""}</script></html>`,
    { status: ok ? 200 : 400, headers },
  );
};

export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const [app, pending] = await Promise.all([readApp(request), readPending(request)]);
  if (params.get("error")) return page(false, params.get("error") === "access_denied" ? "ألغيت الموافقة في X." : `X أعاد الخطأ: ${params.get("error")}`, [clearPending]);
  if (!app || !pending || !params.get("code") || params.get("state") !== pending.state) return page(false, "انتهت مهلة الربط أو فُتح الرابط من متصفح آخر. أغلق النافذة وابدأ الربط من جديد.", [clearPending]);
  try {
    const tokens = await exchangeCode(app, params.get("code"), pending);
    const me = (await xGet("/2/users/me", { "user.fields": "profile_image_url" }, tokens.access)).data;
    const session = { ...tokens, id: me.id, handle: me.username, name: me.name, avatar: me.profile_image_url ?? "", since: Date.now() };
    return page(true, `الحساب @${me.username} محفوظ في هذا المتصفح حتى تزيله بنفسك.`, [await sessionCookie(session), clearPending]);
  } catch (e) {
    return page(false, `تعذّر إكمال الربط: ${e.message}`, [clearPending]);
  }
}
