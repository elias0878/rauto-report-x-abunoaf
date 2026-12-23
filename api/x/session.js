import { appCookie, callbackUrl, clearApp, clearSession, failure, json, readApp, readSession, refreshSession, revoke, sessionCookie, XError } from "../../lib/x.js";

const view = (request, app, session) => ({
  configured: !!app,
  source: app?.source ?? null,
  serverToken: !!process.env.X_BEARER_TOKEN,
  callbackUrl: callbackUrl(request),
  account: session ? { id: session.id, handle: session.handle, name: session.name, avatar: session.avatar, since: session.since } : null,
  expiresAt: session?.expiresAt ?? null,
  needsReconnect: !!session?.needsReconnect,
});

// حالة الربط، مع تجديد مدة الكوكي
export async function GET(request) {
  const [app, session] = await Promise.all([readApp(request), readSession(request)]);
  return json(view(request, app, session), 200, session ? [await sessionCookie(session)] : []);
}

// تجديد رمز الوصول. رمز التجديد يُستخدم مرة واحدة، لذلك تستدعيه الواجهة تحت قفل
export async function POST(request) {
  const [app, session] = await Promise.all([readApp(request), readSession(request)]);
  if (!app || !session) return failure(new XError("لا يوجد حساب X مربوط.", 401, "x_missing"));
  try {
    const next = await refreshSession(app, session);
    return json(view(request, app, next), 200, [await sessionCookie(next)]);
  } catch (e) {
    if (e.code !== "invalid_grant" && e.code !== "invalid_request" && e.status !== 401) return failure(e);
    const kept = { ...session, needsReconnect: true };
    return json(view(request, app, kept), 200, [await sessionCookie(kept)]);
  }
}

// حفظ Client ID الذي أدخله المستخدم، أو حذفه بقيمة فارغة
export async function PUT(request) {
  const body = (await request.json().catch(() => null)) ?? {};
  const id = String(body.clientId ?? "").trim();
  const secret = String(body.clientSecret ?? "").trim();
  if (!id) return json({ ok: true }, 200, [clearApp]);
  if (!/^[\w:.-]{10,200}$/.test(id) || !/^[\w:.-]{0,200}$/.test(secret)) return json({ error: "Client ID أو Client Secret غير صالح." }, 400);
  return json({ ok: true }, 200, [await appCookie({ id, secret })]);
}

export async function DELETE(request) {
  const [app, session] = await Promise.all([readApp(request), readSession(request)]);
  if (app && session) await revoke(app, session).catch(() => {});
  return json({ ok: true }, 200, [clearSession]);
}
