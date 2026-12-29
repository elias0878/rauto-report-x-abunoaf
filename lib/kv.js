// طبقة تخزين دائمة للمزامنة ومهام الخادم.
// في الإنتاج تُقرأ من جدول Supabase‏ (public.xrd_kv) عبر PostgREST بمفتاح service_role،
// أو احتياطياً من متجر Redis مربوط بالمشروع (Vercel KV / Upstash) عبر REST،
// وإن غابت متغيراته تعمل الأداة بوضع المتصفح الاحتياطي دون كسر أي شيء.
// للاختبارات المحلية فقط: XRD_MEMORY_STORE=1 يفعّل ذاكرة داخل العملية نفسها.

const mem = new Map();
const restUrl = () => (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "").replace(/\/$/, "");
const restToken = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
const supaUrl = () => (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const supaKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const memoryMode = () => process.env.XRD_MEMORY_STORE === "1";
const supaMode = () => Boolean(supaUrl() && supaKey());

export const kvAvailable = () => memoryMode() || supaMode() || Boolean(restUrl() && restToken());

async function call(path, init = {}) {
  const res = await fetch(`${restUrl()}${path}`, {
    ...init,
    headers: { authorization: `Bearer ${restToken()}`, ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`kv ${res.status}`);
  return res.json();
}

// --- Supabase PostgREST على جدول xrd_kv(key,value,updated_at) ---
async function supa(path, init = {}) {
  const res = await fetch(`${supaUrl()}/rest/v1/xrd_kv${path}`, {
    ...init,
    headers: { apikey: supaKey(), authorization: `Bearer ${supaKey()}`, "content-type": "application/json", ...(init.headers ?? {}) },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`kv ${res.status}`);
  const text = await res.text();
  return text ? JSON.parse(text) : null;
}
const supaGetRaw = async (key) => {
  const rows = await supa(`?key=eq.${encodeURIComponent(key)}&select=value&limit=1`);
  return Array.isArray(rows) && rows[0] ? rows[0].value : null;
};

// قيم أقفال SET NX تُغلَّف بانتهاء صلاحيتها حتى لا يبقى قفل ميت للأبد
const wrapNx = (value, px) => JSON.stringify({ __xrdExp: Date.now() + px, v: value });
const unwrapNx = (raw) => {
  if (typeof raw !== "string") return raw;
  try {
    const o = JSON.parse(raw);
    if (o && typeof o.__xrdExp === "number" && typeof o.v === "string") return Date.now() > o.__xrdExp ? null : o.v;
  } catch {
    /* قيمة عادية ليست JSON */
  }
  return raw;
};

export async function kvGet(key) {
  if (memoryMode()) return mem.get(key) ?? null;
  if (supaMode()) return unwrapNx(await supaGetRaw(key));
  if (!kvAvailable()) return null;
  const data = await call(`/get/${encodeURIComponent(key)}`);
  return data.result ?? null;
}

export async function kvSet(key, value) {
  if (memoryMode()) {
    mem.set(key, value);
    return;
  }
  if (supaMode()) {
    await supa(`?on_conflict=key`, {
      method: "POST",
      headers: { prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify({ key, value, updated_at: new Date().toISOString() }),
    });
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
  if (supaMode()) {
    await supa(`?key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }).catch(() => {});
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
  if (supaMode()) {
    const cur = await supaGetRaw(key);
    if (cur !== null) {
      if (unwrapNx(cur) !== null) return false;
      // قفل منتهٍ الصلاحية: امسحه ثم حاول الوضع من جديد
      await supa(`?key=eq.${encodeURIComponent(key)}`, { method: "DELETE" }).catch(() => {});
    }
    const rows = await supa(`?on_conflict=key`, {
      method: "POST",
      headers: { prefer: "resolution=ignore-duplicates,return=representation" },
      body: JSON.stringify({ key, value: wrapNx(value, px), updated_at: new Date().toISOString() }),
    });
    return Array.isArray(rows) && rows.length > 0;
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
