// يقرأ اسم الحساب المفتوح من رابط الملف الشخصي في قائمة X، ولا يقرأ الكوكي ولا كلمة المرور.
const find = () => {
  const handle = document.querySelector('a[data-testid="AppTabBar_Profile_Link"]')?.getAttribute("href")?.slice(1);
  if (!handle || !/^\w{1,15}$/.test(handle)) return false;
  chrome.storage.local.get("account").then(({ account }) => {
    if (account?.handle !== handle) chrome.storage.local.set({ account: { handle, at: Date.now() } });
  });
  return true;
};
let tries = 0;
const timer = setInterval(() => {
  if (find() || ++tries > 60) clearInterval(timer);
}, 1000);
