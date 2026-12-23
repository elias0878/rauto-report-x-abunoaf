import { ApiError, server } from "../lib/api";
import { set, type XStatus } from "./store";
import { toast } from "./toast";

const save = (x: XStatus) => {
  set({ x });
  return x;
};
export const loadX = async () => save(await server("/api/x/session"));

/** رمز التجديد يُستخدم مرة واحدة، فالقفل يمنع تبويبين من تجديده معاً. */
export async function ensureFresh(): Promise<void> {
  await navigator.locks.request("xrd-x-refresh", async () => {
    let x = await loadX();
    if (!x.account) return;
    if (!x.needsReconnect && (x.expiresAt ?? 0) - Date.now() < 120_000) x = save(await server("/api/x/session", { method: "POST" }));
    if (x.needsReconnect) throw new ApiError("طلب X إعادة الربط. افتح الإعدادات واضغط «إعادة الربط»؛ حسابك ما زال محفوظاً.", 401, "x_expired");
  });
}

const POPUP = "popup,width=540,height=760";
/**
 * يفتح نافذة الموافقة في X. صفحة الرجوع ترسل إشعاراً عبر القناة بعد حفظ الجلسة.
 * لا نعتمد على win.closed: صفحات X تعزل نافذتها، فتظهر مغلقة وهي مفتوحة.
 */
export function connectX(): boolean {
  if (open("/api/x/login", "xrd-x", POPUP)) return true;
  location.assign("/api/x/login");
  return false;
}
/** يستقبل نتيجة الربط من نافذة الموافقة ما دامت الأداة مفتوحة. */
export function initX(onExpired: () => void) {
  loadX().catch((e) => e?.code === "app_session" && onExpired());
  new BroadcastChannel("xrd-x").onmessage = ({ data }) => {
    if (!data?.ok) return toast("لم يكتمل ربط الحساب. التفاصيل في نافذة X.", false);
    loadX().then(
      (x) => x.account && toast(`رُبط الحساب @${x.account.handle}`),
      () => toast("رُبط الحساب، لكن تعذّر تحديث الصفحة. أعد تحميلها.", false),
    );
  };
}
export async function disconnectX() {
  await server("/api/x/session", { method: "DELETE" });
  await loadX();
}
export async function saveXApp(clientId: string, clientSecret: string) {
  await server("/api/x/session", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId, clientSecret }) });
  return loadX();
}
/** نافذة دخول X العادية. الجلسة يحفظها المتصفح نفسه، ولا تمر كلمة المرور على الأداة. */
export const openXLogin = () => open("https://x.com/i/flow/login", "xrd-x-login", POPUP);
