// طبقة تخزين دائمة للمزامنة ومهام الخادم.
// في الإنتاج تُقرأ من متجر Redis مربوط بالمشروع (Vercel KV / Upstash) عبر REST،
// وإن غابت متغيراته تعمل الأداة بوضع المتصفح الاحتياطي دون كسر أي شيء.
// للاختبارات المحلية فقط: XRD_MEMORY_STORE=1 يفعّل ذاكرة داخل العملية نفسها.

const mem = new Map();
const restUrl = () => (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
const restToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const memoryMode = () => process.env.XRD_MEMORY_STORE === "1";

export const kvAvailable = () => memoryMode() || Boolean(restUrl() && restToken());

async function call(path, init = {}) {
  const res = await fetch(`${restUrl()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${restToken()}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`kv ${res.status}`);
  return res.json();
}

export async function kvGet(key) {
  if (memoryMode()) return mem.get(key) ?? null;
  if (!kvAvailable()) return null;
  const data = await call(`/get/${encodeURIComponent(key)}`);
  return data.result ?? null;
}

export async function kvSet(key, value) {
  if (memoryMode()) {
    mem.set(key, value);
    return;
  }
  if (!kvAvailable()) throw new Error("kv unavailable");
  await call(`/set/${encodeURIComponent(key)}`, { method: "POST", body: value });
}

export async function kvDel(key) {
  if (memoryMode()) {
    mem.delete(key);
    return;
  }
  if (!kvAvailable()) return;
  await call(`/del/${encodeURIComponent(key)}`, { method: "POST" }).catch(() => {});
}

/** وضع قيمة فقط إن لم يوجد المفتاح (SET NX PX). يعيد true إن نجح الوضع. */
export async function kvSetNx(key, value, px) {
  if (memoryMode()) {
    if (mem.has(key)) return false;
    mem.set(key, value);
    return true;
  }
  if (!kvAvailable()) return false;
  const data = await call(`/`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(["SET", key, value, "NX", "PX", px]),
  });
  return data.result === "OK";
}

/** للاختبارات فقط: مسح الذاكرة المحلية. */
export function kvMemoryClear() {
  mem.clear();
}
