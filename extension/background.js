// قائمة الزر الأيمن (لا توجد في Firefox للجوال)، وفتح تبويب النموذج وإغلاقه.
const api = globalThis.browser ?? globalThis.chrome;
const POST = ["https://x.com/*/status/*", "https://twitter.com/*/status/*"];
if (api.contextMenus) {
  api.runtime.onInstalled.addListener(() => {
    api.contextMenus.create({ id: "link", title: "أضف المنشور إلى مكتب البلاغات", contexts: ["link"], targetUrlPatterns: POST });
    api.contextMenus.create({ id: "page", title: "أضف هذا المنشور إلى مكتب البلاغات", contexts: ["page"], documentUrlPatterns: POST });
  });
  api.contextMenus.onClicked.addListener(async (info) => {
    const { app = "https://rauto-report-x-abunoaf.vercel.app" } = await api.storage.local.get("app");
    api.tabs.create({ url: `${app}/?add=${encodeURIComponent(info.linkUrl ?? info.pageUrl)}` });
  });
}
api.runtime.onMessage.addListener((m, sender) => {
  if (m?.type === "close" && sender.tab) api.tabs.remove(sender.tab.id);
  // المصدر سكربت الأداة، ولا نفتح غير نماذج X
  if (m?.type === "open" && String(m.url).startsWith("https://help.x.com/")) api.tabs.create({ url: m.url });
});
