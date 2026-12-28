import { AtSign, ExternalLink, Link2, Search, Square, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { parsePostsJson } from "../lib/exports";
import { parseHandle, parsePostIds } from "../lib/parse";
import { extractAccount, extractLinks, importPosts, search, stopJob, type Depth } from "../state/actions";
import { go, set, useStore } from "../state/store";
import { toast } from "../state/toast";
import { Note, Progress } from "./ui";

const MODES = [
  { id: "account", label: "حساب", icon: AtSign },
  { id: "links", label: "لصق روابط", icon: Link2 },
  { id: "search", label: "بحث بالنص", icon: Search },
] as const;
const DEPTHS: { id: Depth; label: string }[] = [
  { id: "quick", label: "سريع (الأحدث)" },
  { id: "deep", label: "موسّع" },
  { id: "all", label: "كل المتاح" },
];
const MAX_LINKS = 1000;

export function ExtractForm({ initialLinks }: { initialLinks: string }) {
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>(initialLinks ? "links" : "account");
  const job = useStore((s) => s.job);
  const notice = useStore((s) => s.notice);
  const file = useRef<HTMLInputElement>(null);
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const posts = parsePostsJson(await f.text());
      if (!posts.length) throw new Error("empty");
      importPosts(posts);
      toast(`استُورد ${posts.length} منشور`);
    } catch {
      set({ notice: { type: "error", text: "ملف غير صالح. اختر ملف JSON صدّرته من هذه الأداة أو من محللها القديم." } });
    }
  };
  return (
    <section className="card p-4 sm:p-5" aria-label="استخراج المنشورات">
      <div className="mb-4 flex flex-wrap gap-2">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" aria-pressed={mode === id} className={`chip px-3.5 py-1.5 text-sm ${mode === id ? "chip-on" : ""}`} onClick={() => setMode(id)}>
            <Icon size={14} /> {label}
          </button>
        ))}
        <button type="button" className="btn btn-sm ms-auto" onClick={() => file.current?.click()}>
          <Upload size={13} /> استيراد JSON
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            void importFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {mode === "account" && <AccountForm busy={!!job} />}
      {mode === "links" && <LinksForm busy={!!job} initial={initialLinks} />}
      {mode === "search" && <SearchForm busy={!!job} />}

      {job && (
        <div className="mt-4 rounded-xl border border-line bg-ink/60 p-3" aria-live="polite">
          <div className="mb-2 flex items-center gap-3 text-sm">
            <span>
              {job.label}… {job.progress ? `${job.progress[0]}/${job.progress[1]}` : `${job.added} منشور جديد (${job.pages} صفحة)`}
            </span>
            <button type="button" className="btn btn-sm btn-danger ms-auto" onClick={stopJob}>
              <Square size={12} /> إيقاف
            </button>
          </div>
          <Progress label={job.label} value={job.progress ? job.progress[0] / Math.max(1, job.progress[1]) : null} />
          {job.server && <p className="mt-2 text-xs text-slate-400">يعمل على الخادم: سيكمل حتى النهاية حتى لو أغلقت الصفحة، وستصل نتائجه إلى أرشيفك عند عودتك تلقائياً.</p>}
        </div>
      )}
      {notice && !job && (
        <div role={notice.type === "error" ? "alert" : "status"}>
          <Note tone={notice.type} className="mt-4">
            {notice.text}
          </Note>
        </div>
      )}
    </section>
  );
}

function AccountForm({ busy }: { busy: boolean }) {
  const [value, setValue] = useState("");
  const [bad, setBad] = useState(false);
  const [depth, setDepth] = useState<Depth>("deep");
  const [media, setMedia] = useState(true);
  const [viaX, setViaX] = useState(false);
  const canX = useStore((s) => !!s.x?.account || !!s.x?.serverToken);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const handle = parseHandle(value);
        setBad(!handle);
        if (handle) void extractAccount(handle, depth, media, canX && viaX);
      }}
      className="space-y-3"
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="field py-2.5 text-base sm:text-sm" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} placeholder="@username  أو  https://x.com/username" aria-label="اسم المستخدم أو رابط الحساب" aria-invalid={bad} autoComplete="off" spellCheck={false} />
        <button type="submit" className="btn btn-primary shrink-0" disabled={busy || !value.trim()}>
          استخراج المنشورات
        </button>
      </div>
      {bad && <p className="text-sm text-rose-300">اسم المستخدم غير صالح. يقبل حروفاً إنجليزية وأرقاماً و _ حتى 15 خانة.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {DEPTHS.map((d) => (
          <button key={d.id} type="button" aria-pressed={depth === d.id} className={`chip ${depth === d.id ? "chip-on" : ""}`} onClick={() => setDepth(d.id)}>
            {d.label}
          </button>
        ))}
        <label className="flex items-center gap-2 text-xs text-slate-400 sm:ms-2">
          <input type="checkbox" className="size-4 accent-sky-500" checked={media} onChange={(e) => setMedia(e.target.checked)} /> ادمج أرشيف الوسائط
        </label>
        {canX && (
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" className="size-4 accent-sky-500" checked={viaX} onChange={(e) => setViaX(e.target.checked)} /> عبر X API (نحو 0.005$ لكل منشور من رصيدك)
          </label>
        )}
      </div>
    </form>
  );
}

function LinksForm({ busy, initial }: { busy: boolean; initial: string }) {
  const [value, setValue] = useState(initial);
  const ids = parsePostIds(value);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void extractLinks(ids.slice(0, MAX_LINKS));
      }}
    >
      <textarea className="field min-h-28 text-left" dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} placeholder={"https://x.com/user/status/123…\nhttps://x.com/user/status/456…"} aria-label="روابط المنشورات" spellCheck={false} />
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy || !ids.length}>
          جلب {ids.length || ""} منشور
        </button>
        <p className="text-xs text-slate-400">تُضاف إلى القائمة الحالية وتُحلَّل تلقائياً. الحد {MAX_LINKS} في المرة الواحدة.</p>
      </div>
    </form>
  );
}

function SearchForm({ busy }: { busy: boolean }) {
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [since, setSince] = useState("");
  const [until, setUntil] = useState("");
  const [viaX, setViaX] = useState(true);
  const x = useStore((s) => s.x);
  const failed = useStore((s) => s.notice?.code === "search_unavailable");
  const canX = !!x?.account || !!x?.serverToken;
  const author = from.trim() ? parseHandle(from) : null;
  const query = [q.trim(), author && `from:${author}`, since && `since:${since}`, until && `until:${until}`].filter(Boolean).join(" ");
  const valid = !!(q.trim() || author) && (!from.trim() || !!author);
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void search(query, canX && viaX);
      }}
    >
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="sm:col-span-2">
          <span className="label">كلمات أو عبارة</span>
          <input className="field" dir="auto" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="label">من حساب (اختياري)</span>
          <input className="field" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} placeholder="@username" aria-invalid={!!from.trim() && !author} />
        </label>
        <label className="sm:col-span-2">
          <span className="label">من تاريخ</span>
          <input type="date" className="field" value={since} onChange={(e) => setSince(e.target.value)} />
        </label>
        <label className="sm:col-span-2">
          <span className="label">قبل تاريخ</span>
          <input type="date" className="field" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy || !valid}>
          <Search size={15} /> بحث داخل الأداة
        </button>
        <a className={`btn ${valid ? "" : "pointer-events-none opacity-45"}`} aria-disabled={!valid} href={`https://x.com/search?q=${encodeURIComponent(query)}&f=live`} target="_blank" rel="noopener noreferrer">
          <ExternalLink size={15} /> فتح البحث في X
        </a>
        {canX && (
          <label className="flex items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" className="size-4 accent-sky-500" checked={viaX} onChange={(e) => setViaX(e.target.checked)} /> عبر X API على الخادم (حتى 2000 نتيجة في آخر 7 أيام، وتكلفتها بحسب الاستخدام)
          </label>
        )}
      </div>
      {(failed || !canX) && (
        <Note tone={failed ? "warning" : "info"}>
          البحث المجاني يتوقف كثيراً من مصدره.{" "}
          <button type="button" className="font-bold text-sky-300 underline" onClick={() => go("settings")}>
            اربط حساب X
          </button>{" "}
          ليعمل البحث الرسمي، أو افتح البحث في X وانسخ روابط المنشورات إلى «لصق روابط».
        </Note>
      )}
    </form>
  );
}
