import type { ReportJob } from "../lib/types";
import { addLog } from "./actions";
import { get, set } from "./store";

const APP = "xrd-app";
const EXT = "xrd-ext";
const send = (type: string, payload: object = {}) => postMessage({ source: APP, type, ...payload }, location.origin);

/** ما أُرسل ينتقل إلى السجل بمعرّف البلاغ نفسه، ثم يُحذف من طابور الإضافة، فلا يتكرر. */
function absorb(jobs: ReportJob[]) {
  const sent = jobs.filter((j) => j.state === "sent");
  for (const j of sent) addLog({ id: j.id, date: j.at, categoryId: j.categoryId, handle: j.username, tweetIds: j.tweetIds, links: j.links, method: "form" });
  if (sent.length) removeJobs(sent.map((j) => j.id));
}

export function initExtension() {
  addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== EXT || e.data.type !== "ready") return;
    const jobs: ReportJob[] | null = Array.isArray(e.data.jobs) ? e.data.jobs : null;
    set({ extension: String(e.data.version), jobs: jobs?.filter((j) => j.state !== "sent") ?? null });
    if (jobs) absorb(jobs);
    const handle = e.data.account?.handle;
    // الحساب لا يُحذف تلقائياً: الإضافة تضيف أو تحدّث فقط
    if (handle && handle !== get().xBrowser?.handle) set({ xBrowser: { handle, at: Date.now(), by: "extension" } });
  });
  const ping = () => send("ping");
  ping();
  addEventListener("focus", ping);
  document.addEventListener("visibilitychange", () => !document.hidden && ping());
}

/** تفتح الإضافة تبويب النماذج. علامة ‎#xrd‎ تجعلها تنفّذ الطابور فيه. */
export const openRunner = (url: string) => send("open", { open: `${url}#xrd` });
export function sendJobs(jobs: ReportJob[]) {
  if (!jobs[0]) return;
  send("jobs", { jobs, open: `${jobs[0].url}#xrd` });
  set((s) => ({ jobs: [...(s.jobs ?? []), ...jobs] }));
}
export const updateJob = (job: ReportJob) => send("jobs", { jobs: [job] });
export const removeJobs = (ids: string[]) => send("remove", { ids });
export const forgetExtensionAccount = () => send("forget");
