// مزامنة إعدادات وتعديلات الحساب داخل الخادم: تعمل من أي جهاز، وتبقى بعد تغيير الجهاز أو المتصفح.
import { accountId, getSyncState, kvAvailable, putSyncState } from "../../lib/sync.js";
import { json } from "../../lib/x.js";

const unavailable = () => json({ error: "المزامنة السحابية غير مفعّلة بعد على الخادم (يلزم ربط مخزن دائم). بياناتك على هذا الجهاز محفوظة وتعمل الأداة كاملة.", code: "sync_unavailable" }, 503);

export async function GET() {
  if (!kvAvailable()) return unavailable();
  try {
    return json(await getSyncState(await accountId()));
  } catch {
    return unavailable();
  }
}

export async function PUT(request) {
  if (!kvAvailable()) return unavailable();
  const body = await request.json().catch(() => null);
  if (!body || typeof body.payload !== "object" || body.payload === null) return json({ error: "بيانات مزامنة غير صالحة." }, 400);
  if (JSON.stringify(body.payload).length > 8_000_000) return json({ error: "بيانات المزامنة أكبر من الحد المسموح.", code: "too_large" }, 413);
  try {
    const result = await putSyncState(await accountId(), body.rev ?? null, body.payload);
    if (!result.ok) return json({ error: "غُيّرت البيانات من جهاز آخر. حدّثت الأداة نسختك.", code: "rev_conflict", rev: result.rev, updatedAt: result.updatedAt, payload: result.payload }, 409);
    return json({ rev: result.rev, updatedAt: result.updatedAt });
  } catch {
    return unavailable();
  }
}
