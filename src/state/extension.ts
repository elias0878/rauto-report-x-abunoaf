import { get, set } from "./store";

const APP = "xrd-app";
const EXT = "xrd-ext";
export interface FillBatch {
  username: string;
  links: string[];
  details: string;
  title: string;
}
const send = (type: string, payload: object = {}) => postMessage({ source: APP, type, ...payload }, location.origin);

export function initExtension() {
  addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== EXT) return;
    if (e.data.type === "ready") {
      set({ extension: String(e.data.version) });
      const handle = e.data.account?.handle;
      // الحساب لا يُحذف تلقائياً: الإضافة تضيف أو تحدّث فقط
      if (handle && handle !== get().xBrowser?.handle) set({ xBrowser: { handle, at: Date.now(), by: "extension" } });
    }
  });
  const ping = () => send("ping");
  ping();
  addEventListener("focus", ping);
}
/** يسلّم الدفعة إلى الإضافة، لتملأ بها نموذج البلاغ عند فتحه. */
export const sendBatch = (batch: FillBatch) => send("batch", { batch });
export const forgetExtensionAccount = () => send("forget");
