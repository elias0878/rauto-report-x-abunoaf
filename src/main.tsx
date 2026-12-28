import { createRoot } from "react-dom/client";
import { App, preloadTabs } from "./components/App";
import { parsePostIds } from "./lib/parse";
import { boot, extractLinks } from "./state/actions";
import { initAnalysis } from "./state/analysis";
import { initExtension } from "./state/extension";
import { set } from "./state/store";
import { initSync, resumeServerJobs } from "./state/sync";
import { initX } from "./state/xaccount";
import "./styles.css";

// رابط وصل من الإضافة (?add=) أو من مشاركة الهاتف (?text= و ?url=)
const params = new URLSearchParams(location.search);
const shared = ["add", "url", "text", "title"]
  .map((k) => params.get(k) ?? "")
  .join("\n")
  .trim();
const ids = parsePostIds(shared);
if (location.search) history.replaceState(null, "", location.pathname + location.hash);

initAnalysis();
initExtension();
createRoot(document.getElementById("root")!).render(<App shared={ids.length ? shared : ""} />);

void boot().then(async () => {
  // مزامنة الحساب من الخادم، ثم استئناف مهام الخادم الجارية واستيراد نتيجتها
  await initSync().catch(() => {});
  void resumeServerJobs();
  if (ids.length) void extractLinks(ids);
});
initX(() => set({ sessionExpired: true }));
addEventListener("load", () => setTimeout(preloadTabs, 1500));
