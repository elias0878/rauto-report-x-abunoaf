import { ArrowDownWideNarrow, ArrowUpNarrowWide, SlidersHorizontal, X } from "lucide-react";
import { useMemo, useState } from "react";
import { LEVELS } from "../analyzer/engine";
import { CATEGORIES } from "../analyzer/rules";
import { activeFilters, DEFAULT_FILTERS, type Filters } from "../lib/filters";
import { KIND_LABELS } from "../lib/parse";
import type { PostKind } from "../lib/types";
import { set, useStore } from "../state/store";

const SORTS: [Filters["sort"], string][] = [
  ["date", "تاريخ النشر"],
  ["score", "درجة التحليل"],
  ["likes", "الإعجابات"],
  ["reposts", "إعادة النشر"],
  ["replies", "الردود"],
  ["views", "المشاهدات"],
];
const MINIMUMS: ["minLikes" | "minReposts" | "minReplies" | "minViews", string][] = [
  ["minLikes", "أدنى إعجابات"],
  ["minReposts", "أدنى إعادة نشر"],
  ["minReplies", "أدنى ردود"],
  ["minViews", "أدنى مشاهدات"],
];
const names = new Intl.DisplayNames(["ar"], { type: "language" });
const langName = (code: string) => {
  try {
    return code === "und" || code === "zxx" || /^q/.test(code) ? "بلا لغة محددة" : (names.of(code) ?? code);
  } catch {
    return code;
  }
};

export function FilterPanel() {
  const f = useStore((s) => s.filters);
  const posts = useStore((s) => s.posts);
  const [open, setOpen] = useState(false);
  const change = <K extends keyof Filters>(key: K, value: Filters[K]) => set((s) => ({ filters: { ...s.filters, [key]: value } }));
  const authors = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of posts) m.set(p.author.handle, (m.get(p.author.handle) ?? 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, 200);
  }, [posts]);
  const langs = useMemo(() => [...new Set(posts.map((p) => p.lang).filter(Boolean))].sort(), [posts]);
  const active = activeFilters(f);
  const picker = <K extends "media" | "lang" | "author" | "reported" | "state">(key: K, label: string, options: [string, string][]) => (
    <label>
      <span className="label">{label}</span>
      <select className="field" value={f[key]} onChange={(e) => change(key, e.target.value as Filters[K])}>
        {options.map(([v, t]) => (
          <option key={v} value={v}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <section className="card p-4" aria-label="الفلاتر">
      <div className="grid gap-3 sm:grid-cols-2">
        <label>
          <span className="label">بحث في النص والروابط</span>
          <input className="field" dir="auto" value={f.query} onChange={(e) => change("query", e.target.value)} placeholder="ابحث…" />
        </label>
        <label>
          <span className="label">كلمات للرصد (افصل بفاصلة)</span>
          <input className="field" dir="auto" value={f.keywords} onChange={(e) => change("keywords", e.target.value)} placeholder="تظهر المطابقة فقط وتُبرز الكلمات" />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {(["all", "flagged", ...LEVELS.map((l) => l.id)] as Filters["level"][]).map((l) => (
          <button key={l} type="button" aria-pressed={f.level === l} className={`chip ${f.level === l ? "chip-on" : ""}`} onClick={() => change("level", l)}>
            {l === "all" ? "كل المستويات" : l === "flagged" ? "المشتبه بها" : LEVELS.find((x) => x.id === l)!.label}
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select className="field w-auto py-1.5" value={f.sort} onChange={(e) => change("sort", e.target.value as Filters["sort"])} aria-label="ترتيب حسب">
          {SORTS.map(([v, t]) => (
            <option key={v} value={v}>
              ترتيب: {t}
            </option>
          ))}
        </select>
        <button type="button" className="btn btn-sm py-2" onClick={() => change("dir", f.dir === "desc" ? "asc" : "desc")}>
          {f.dir === "desc" ? <ArrowDownWideNarrow size={14} /> : <ArrowUpNarrowWide size={14} />} {f.dir === "desc" ? "تنازلي" : "تصاعدي"}
        </button>
        <button type="button" className="btn btn-sm py-2" aria-expanded={open} onClick={() => setOpen(!open)}>
          <SlidersHorizontal size={14} /> فلاتر متقدمة
        </button>
        {active > 0 && (
          <button type="button" className="btn btn-sm py-2" onClick={() => set((s) => ({ filters: { ...DEFAULT_FILTERS, sort: s.filters.sort, dir: s.filters.dir } }))}>
            <X size={14} /> مسح ({active})
          </button>
        )}
      </div>
      {open && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(KIND_LABELS) as PostKind[]).map((k) => {
              const on = f.kinds.includes(k);
              return (
                <button key={k} type="button" aria-pressed={on} className={`chip ${on ? "chip-on" : ""}`} onClick={() => change("kinds", on ? f.kinds.filter((x) => x !== k) : [...f.kinds, k])}>
                  {KIND_LABELS[k]}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <label>
              <span className="label">فئة التحليل</span>
              <select className="field" value={f.category} onChange={(e) => change("category", e.target.value)}>
                <option value="">الكل</option>
                {CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {picker("state", "الحالة", [
              ["all", "الكل"],
              ["undecided", "لم أراجعه"],
              ["violation", "قررت أنه مخالف"],
              ["safe", "قررت أنه سليم"],
              ["ai", "رآه النموذج مخالفاً"],
              ["gone", "لم يعد متاحاً"],
              ["copied", "نص مكرر"],
            ])}
            {picker("reported", "البلاغ", [
              ["all", "الكل"],
              ["new", "لم يُبلَّغ عنه"],
              ["reported", "سبق الإبلاغ"],
            ])}
            {picker("media", "الوسائط", [
              ["all", "الكل"],
              ["with", "تحتوي وسائط"],
              ["without", "بدون وسائط"],
              ["photo", "صور"],
              ["video", "فيديو / GIF"],
            ])}
            {picker("lang", "اللغة", [["", "الكل"], ...langs.map((l): [string, string] => [l, langName(l)])])}
            {picker("author", "الكاتب", [["", "الكل"], ...authors.map(([a, n]): [string, string] => [a, `@${a} (${n})`])])}
            <label>
              <span className="label">من تاريخ</span>
              <input type="date" className="field" value={f.from} onChange={(e) => change("from", e.target.value)} />
            </label>
            <label>
              <span className="label">إلى تاريخ</span>
              <input type="date" className="field" value={f.to} onChange={(e) => change("to", e.target.value)} />
            </label>
            {MINIMUMS.map(([key, label]) => (
              <label key={key}>
                <span className="label">{label}</span>
                <input type="number" min={0} className="field" value={f[key]} onChange={(e) => change(key, e.target.value)} />
              </label>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
