// قائمة الزر الأيمن (لا توجد في Firefox للجوال)، وفتح تبويب النموذج وإغلاقه والرجوع إلى تبويب الأداة.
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
api.runtime.onMessage.addListener(async (m, sender) => {
  // انتهى الطابور: أغلق تبويب النموذج وفعّل تبويب الأداة الذي فُتحت منه البلاغات حتى يعود المستخدم إلى مكانه
  if (m?.type === "close" && sender.tab) {
    const { appTabId, appWindowId } = await api.storage.local.get(["appTabId", "appWindowId"]);
    try { await api.tabs.remove(sender.tab.id); } catch {}
    if (appTabId != null) {
      try {
        await api.tabs.update(appTabId, { active: true });
        if (appWindowId != null) await api.windows.update(appWindowId, { focused: true });
      } catch {}
    }
    return;
  }
  // المصدر سكربت الأداة، ولا نفتح غير نماذج X. نحفظ تبويب الأداة للرجوع إليه عند الانتهاء
  if (m?.type === "open" && String(m.url).startsWith("https://help.x.com/")) {
    const tab = await api.tabs.create({ url: m.url }).catch(() => null);
    await api.storage.local
      .set({ appTabId: sender.tab?.id ?? null, appWindowId: sender.tab?.windowId ?? null, runnerTabId: tab?.id ?? null })
      .catch(() => {});
  }
});
