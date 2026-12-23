import { Archive, FileText, FolderKanban, Gavel, ListChecks, Settings, ShieldCheck } from "lucide-react";
import { Component, useEffect, useState, type ComponentType, type ReactNode } from "react";
import { go, useStore, type Tab } from "../state/store";
import { PostsTab } from "./PostsTab";
import { Note, Toasts } from "./ui";

type LazyTab = Exclude<Tab, "posts">;
const LOADERS: Record<LazyTab, () => Promise<ComponentType>> = {
  review: () => import("./ReviewTab").then((m) => m.ReviewTab),
  report: () => import("./ReportTab").then((m) => m.ReportTab),
  cases: () => import("./CasesTab").then((m) => m.CasesTab),
  log: () => import("./LogTab").then((m) => m.LogTab),
  settings: () => import("./SettingsTab").then((m) => m.SettingsTab),
};
const loaded = new Map<LazyTab, ComponentType>();
const load = async (tab: LazyTab) => {
  loaded.set(tab, loaded.get(tab) ?? (await LOADERS[tab]()));
};
/** تُجلب بقية التبويبات بعد أن تهدأ الصفحة، فتُفتح فوراً عند الضغط. */
export const preloadTabs = () => (Object.keys(LOADERS) as LazyTab[]).forEach((t) => void load(t).catch(() => {}));

function Lazy({ tab }: { tab: LazyTab }) {
  const [, refresh] = useState(0);
  const [error, setError] = useState<unknown>(null);
  const Content = loaded.get(tab);
  useEffect(() => {
    if (!Content) load(tab).then(() => refresh((n) => n + 1), setError);
  }, [tab, Content]);
  if (error) throw error;
  return Content ? <Content /> : <p className="py-10 text-center text-sm text-slate-400">جارٍ الفتح…</p>;
}

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.error(e);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <Note tone="error">
        تعذّر عرض هذا القسم. بياناتك محفوظة.{" "}
        <button type="button" className="font-bold underline" onClick={() => location.reload()}>
          أعد تحميل الصفحة
        </button>
        ، وإن انتهت جلستك فستظهر صفحة الدخول.
      </Note>
    );
  }
}

export function App({ shared }: { shared: string }) {
  const tab = useStore((s) => s.tab);
  const expired = useStore((s) => s.sessionExpired);
  const storageFailed = useStore((s) => s.storageFailed);
  const count = useStore((s) => s.posts.length);
  const selected = useStore((s) => s.selected.size);
  const cases = useStore((s) => s.cases.length);
  const tabs: { id: Tab; label: string; icon: typeof Gavel; badge?: number }[] = [
    { id: "posts", label: "المنشورات", icon: FileText, badge: count },
    { id: "review", label: "المراجعة", icon: ListChecks },
    { id: "report", label: "البلاغ", icon: Gavel, badge: selected },
    { id: "cases", label: "القضايا", icon: FolderKanban, badge: cases },
    { id: "log", label: "السجل", icon: Archive },
    { id: "settings", label: "الإعدادات", icon: Settings },
  ];
  return (
    <div className="min-h-screen">
      <Toasts />
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-sky-500 text-slate-950">
              <ShieldCheck size={21} />
            </span>
            <div>
              <h1 className="text-base leading-tight font-bold">مكتب بلاغات X</h1>
              <p className="text-xs text-slate-400">أبو نواف</p>
            </div>
          </div>
          <nav className="flex gap-1 max-lg:w-full max-lg:justify-between lg:ms-auto" aria-label="الأقسام">
            {tabs.map(({ id, label, icon: Icon, badge }) => (
              <button
                key={id}
                type="button"
                aria-current={tab === id ? "page" : undefined}
                onClick={() => go(id)}
                className={`relative flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-sm transition-colors max-sm:flex-1 max-sm:flex-col max-sm:gap-0.5 max-sm:px-0.5 max-sm:text-[11px] ${tab === id ? "bg-raised text-sky-300" : "text-slate-400 hover:text-slate-100"}`}
              >
                <Icon size={16} /> {label}
                {!!badge && <span className="rounded-full bg-sky-500/20 px-1.5 text-[11px] leading-5 text-sky-200 tabular-nums max-sm:absolute max-sm:-top-1 max-sm:start-1/2 max-sm:bg-sky-900 max-sm:text-[10px] max-sm:leading-4">{badge}</span>}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">
        {expired && (
          <Note tone="warning" className="mb-4">
            انتهت جلستك في الأداة.{" "}
            <button type="button" className="font-bold underline" onClick={() => location.reload()}>
              سجّل الدخول من جديد
            </button>
            . أرشيفك محفوظ.
          </Note>
        )}
        {storageFailed && (
          <Note tone="error" className="mb-4">
            تعذّر الحفظ في هذا المتصفح (تصفح خاص أو امتلاء المساحة). صدّر ما تحتاجه قبل إغلاق الصفحة.
          </Note>
        )}
        {/* يبقى تبويب المنشورات محمّلاً حتى لا يضيع ما كُتب في نموذجه */}
        <div hidden={tab !== "posts"}>
          <Boundary>
            <PostsTab shared={shared} />
          </Boundary>
        </div>
        {tab !== "posts" && (
          <Boundary key={tab}>
            <Lazy tab={tab} />
          </Boundary>
        )}
      </main>
    </div>
  );
}
