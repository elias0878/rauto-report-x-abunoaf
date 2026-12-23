// يصل بين صفحة الأداة والإضافة: يستلم الدفعة، ويخبر الأداة باسم حساب X المفتوح في المتصفح.
const send = async () => {
  const { account } = await chrome.storage.local.get("account");
  postMessage({ source: "xrd-ext", type: "ready", version: chrome.runtime.getManifest().version, account: account ?? null }, location.origin);
};
addEventListener("message", async (e) => {
  if (e.source !== window || e.data?.source !== "xrd-app") return;
  const { type, batch } = e.data;
  if (type === "ping") {
    await chrome.storage.local.set({ app: location.origin });
    send();
  } else if (type === "batch" && Array.isArray(batch?.links)) {
    await chrome.storage.local.set({ batch: { ...batch, at: Date.now() } });
  } else if (type === "forget") {
    await chrome.storage.local.remove("account");
    send();
  }
});
chrome.storage.onChanged.addListener((c) => c.account && send());
send();
