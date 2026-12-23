// قائمة الزر الأيمن: إرسال منشور من x.com إلى الأداة.
const POST = ["https://x.com/*/status/*", "https://twitter.com/*/status/*"];
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "link", title: "أضف المنشور إلى مكتب البلاغات", contexts: ["link"], targetUrlPatterns: POST });
  chrome.contextMenus.create({ id: "page", title: "أضف هذا المنشور إلى مكتب البلاغات", contexts: ["page"], documentUrlPatterns: POST });
});
chrome.contextMenus.onClicked.addListener(async (info) => {
  const { app = "https://rauto-report-x-abunoaf.vercel.app" } = await chrome.storage.local.get("app");
  chrome.tabs.create({ url: `${app}/?add=${encodeURIComponent(info.linkUrl ?? info.pageUrl)}` });
});
