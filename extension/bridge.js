// يصل بين صفحة الأداة والإضافة: يستلم البلاغات، ويعيد حالتها، ويخبر الأداة باسم حساب X المفتوح.
const send = async () => {
  const all = await store.get(null);
  const jobs = Object.keys(all).filter((k) => k.startsWith("job:")).map((k) => all[k]).sort((a, b) => a.n - b.n);
  postMessage({ source: "xrd-ext", type: "ready", version: api.runtime.getManifest().version, account: all.account ?? null, jobs }, location.origin);
};
addEventListener("message", async (e) => {
  if (e.source !== window || e.data?.source !== "xrd-app") return;
  const { type, jobs, ids, open: url } = JSON.parse(JSON.stringify(e.data));
  if (type === "jobs" && Array.isArray(jobs)) await store.set(Object.fromEntries(jobs.map((j) => [`job:${j.id}`, j])));
  // نفتح التبويب بعد الحفظ، ومن الإضافة حتى لا يمنعه مانع النوافذ
  if (url) return api.runtime.sendMessage({ type: "open", url }).catch(() => window.open(url, "_blank", "noopener"));
  if (type === "ping") {
    await store.set({ app: location.origin });
    send();
  } else if (type === "remove" && Array.isArray(ids)) {
    await store.remove(ids.map((id) => `job:${id}`));
  } else if (type === "forget") {
    await store.remove("account");
    send();
  }
});
let timer;
api.storage.onChanged.addListener((c) => {
  if (!Object.keys(c).some((k) => k === "account" || k.startsWith("job:"))) return;
  clearTimeout(timer);
  timer = setTimeout(send, 60);
});
send();
