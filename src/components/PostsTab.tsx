import { CopyCheck, Download, Eye, EyeOff, FolderPlus, Gavel, ListRestart, ScanSearch, Sparkles, Trash2, Users, Zap } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { FLAG_MIN } from "../lib/filters";
import { formatCount, formatMonth } from "../lib/format";
import { splitKeywords } from "../lib/text";
import type { Post } from "../lib/types";
import { aiReview, checkAvailability, clearList, expandAuthors, hasOlder, loadOlder, prepareReport, select, selectOnly, toggle } from "../state/actions";
import { reanalyze } from "../state/analysis";
import { go, set, useStore } from "../state/store";
import { CaseDialog, ExportDialog, RepliesDialog } from "./dialogs";
import { ExtractForm } from "./ExtractForm";
import { FilterPanel } from "./FilterPanel";
import { useCopies, useReported, useSelectedPosts, useVisible } from "./hooks";
import { PostList } from "./PostList";
import { Avatar, Empty, Handle, Note, Progress } from "./ui";

const STEPS = [
  ["١. استخرج", "أدخل اسم حساب أو الصق روابط. تُجلب المنشورات والردود والوسائط في متصفحك وتُحفظ أولاً بأول."],
  ["٢. راجع", "يرتب المحلل المنشورات حسب الاشتباه ويشرح السبب، وأنت تقرر المخالف منها."],
  ["٣. أبلغ", "تُجمع الروابط حسب الحساب والفئة وحد كل نموذج رسمي، وبعد تأكيدك تعبّئها الإضافة وترسلها."],
];

export function PostsTab({ shared }: { shared: string }) {
  const posts = useStore((s) => s.posts);
  const profile = useStore((s) => s.profile);
  const job = useStore((s) => s.job);
  const blur = useStore((s) => s.settings.blur);
  const keywords = useStore((s) => s.filters.keywords);
  const older = useStore((s) => !!s.profile && hasOlder(s.cursors));
  const reported = useReported();
  const copies = useCopies();
  const visible = useVisible(reported, copies);
  const words = useMemo(() => splitKeywords(keywords), [keywords]);
  const [replies, setReplies] = useState<Post | null>(null);
  const openReplies = useCallback((p: Post) => setReplies(p), []);
  return (
    <div className="space-y-4">
      <ExtractForm initialLinks={shared} />
      {!posts.length && !profile && !job && (
        <section className="grid gap-3 sm:grid-cols-3">
          {STEPS.map(([title, text]) => (
            <div key={title} className="card p-4">
              <h2 className="font-bold text-sky-300">{title}</h2>
              <p className="mt-1 text-sm leading-7 text-slate-400">{text}</p>
            </div>
          ))}
        </section>
      )}
      {(profile || posts.length > 0) && <Summary copies={copies} />}
      {posts.length > 0 && (
        <>
          <Suspects reported={reported} />
          <FilterPanel />
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-400">
            <span data-testid="count">
              {visible.length} نتيجة من {posts.length}
            </span>
            <button type="button" className="btn btn-sm ms-auto" aria-pressed={blur} onClick={() => set((s) => ({ settings: { ...s.settings, blur: !s.settings.blur } }))}>
              {blur ? <EyeOff size={13} /> : <Eye size={13} />} {blur ? "الوسائط مخفية" : "الوسائط ظاهرة"}
            </button>
            <button type="button" className="btn btn-sm" disabled={!!job} onClick={() => void checkAvailability(visible)} title="يفحص حتى 200 منشور من النتائج الحالية">
              <ScanSearch size={13} /> فحص المحذوف
            </button>
            <button type="button" className="btn btn-sm" onClick={clearList} title="المنشورات تبقى في الأرشيف">
              <Trash2 size={13} /> تفريغ القائمة
            </button>
          </div>
          {visible.length ? <PostList posts={visible} reported={reported} copies={copies} keywords={words} onToggle={toggle} onReplies={openReplies} /> : <Empty>لا توجد منشورات تطابق الفلاتر الحالية.</Empty>}
        </>
      )}
      {older && !job && (
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="btn" onClick={() => void loadOlder(5)}>
            <Download size={15} /> جلب منشورات أقدم
          </button>
          <button type="button" className="btn" onClick={() => void loadOlder(200)}>
            استخراج الكل حتى النهاية
          </button>
        </div>
      )}
      {posts.length > 0 && <SelectionBar visible={visible} />}
      {replies && <RepliesDialog post={replies} reported={reported} onClose={() => setReplies(null)} />}
    </div>
  );
}

function Summary({ copies }: { copies: Map<string, number> }) {
  const profile = useStore((s) => s.profile);
  const posts = useStore((s) => s.posts);
  const gone = useMemo(() => posts.filter((p) => p.goneAt).length, [posts]);
  const span = useMemo(() => {
    const own = posts.filter((p) => p.createdAt && !p.repostedBy);
    return own.length ? [Math.min(...own.map((p) => p.createdAt)), Math.max(...own.map((p) => p.createdAt))] : null;
  }, [posts]);
  const show = (state: "gone" | "copied") => set((s) => ({ filters: { ...s.filters, state } }));
  return (
    <section className="card p-4">
      {profile && (
        <div className="mb-3 flex items-start gap-3">
          <Avatar src={profile.avatar} name={profile.name} size={52} />
          <div className="min-w-0">
            <h2 className="font-bold">
              <bdi>{profile.name}</bdi> <Handle name={profile.handle} />
            </h2>
            {profile.bio && (
              <p dir="auto" className="text-sm leading-7 break-words text-slate-300">
                {profile.bio}
              </p>
            )}
            {profile.joined > 0 && (
              <p className="text-xs text-slate-400">
                {formatCount(profile.followers)} متابِع · {formatCount(profile.statuses)} منشور · انضم {formatMonth(profile.joined)}
              </p>
            )}
          </div>
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-400">
        <span>
          <b className="text-slate-100 tabular-nums">{posts.length}</b> منشور محفوظ
        </span>
        {span && (
          <span>
            من {formatMonth(span[0])} إلى {formatMonth(span[1])}
          </span>
        )}
        {gone > 0 && (
          <button type="button" className="text-rose-300 underline" onClick={() => show("gone")}>
            {gone} لم يعد متاحاً
          </button>
        )}
        {copies.size > 0 && (
          <button type="button" className="text-fuchsia-300 underline" onClick={() => show("copied")}>
            {copies.size} بنص مكرر
          </button>
        )}
      </p>
    </section>
  );
}

/** نتيجة التحليل، وزر يجهّز البلاغ من المشتبه بها مباشرة. */
function Suspects({ reported }: { reported: Set<string> }) {
  const posts = useStore((s) => s.posts);
  const analysis = useStore((s) => s.analysis);
  const analyzing = useStore((s) => s.analyzing);
  const error = useStore((s) => s.analysisError);
  const decisions = useStore((s) => s.decisions);
  const list = useMemo(
    () => posts.filter((p) => (analysis.get(p.id)?.score ?? 0) >= FLAG_MIN && !reported.has(p.id) && decisions.get(p.id)?.verdict !== "safe").sort((a, b) => analysis.get(b.id)!.score - analysis.get(a.id)!.score),
    [posts, analysis, reported, decisions],
  );
  const strong = useMemo(() => list.filter((p) => analysis.get(p.id)!.score >= 45 || decisions.get(p.id)?.verdict === "violation"), [list, analysis, decisions]);
  if (error)
    return (
      <Note tone="error">
        {error}{" "}
        <button type="button" className="font-bold underline" onClick={reanalyze}>
          إعادة المحاولة
        </button>
      </Note>
    );
  return (
    <section className="card p-4" aria-label="نتيجة التحليل">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm" data-testid="suspects">
          <b className="text-lg text-slate-100 tabular-nums">{list.length}</b> منشور مشتبه به، منها <b className="text-orange-200 tabular-nums">{strong.length}</b> بدرجة مرتفعة أو حرجة
        </p>
        <span className="ms-auto flex flex-wrap gap-2">
          <button
            type="button"
            className="btn btn-sm py-2"
            disabled={!list.length}
            onClick={() => {
              set((s) => ({ filters: { ...s.filters, level: "flagged", sort: "score", dir: "desc" } }));
              go("review");
            }}
          >
            <ListRestart size={14} /> راجعها واحداً واحداً
          </button>
          <button type="button" className="btn btn-sm btn-primary py-2" disabled={!strong.length} onClick={() => prepareReport(strong)}>
            <Zap size={14} /> جهّز البلاغ ({strong.length})
          </button>
        </span>
      </div>
      {analyzing && (
        <div className="mt-3">
          <Progress label="تحليل المنشورات" value={analyzing.done / analyzing.total} />
          <p className="mt-1 text-xs text-slate-400">
            يحلل {analyzing.done} من {analyzing.total}
          </p>
        </div>
      )}
      <p className="mt-2 text-xs leading-6 text-slate-500">المحلل يقترح ولا يحكم: راجع كل منشور قبل الإبلاغ، فقد يخطئ في المزاح والاقتباس والأخبار.</p>
    </section>
  );
}

function SelectionBar({ visible }: { visible: Post[] }) {
  const picked = useSelectedPosts();
  const job = useStore((s) => s.job);
  const profile = useStore((s) => s.profile);
  const [dialog, setDialog] = useState<"export" | "case" | null>(null);
  const shown = useMemo(() => new Set(visible.map((p) => p.id)), [visible]);
  const outside = picked.filter((p) => !shown.has(p.id)).length;
  const others = useMemo(() => [...new Set(picked.map((p) => p.author.handle))].filter((h) => h.toLowerCase() !== profile?.handle.toLowerCase()).slice(0, 10), [picked, profile]);
  const target = picked.length ? picked : visible;
  return (
    <div className="sticky bottom-3 z-30">
      <div className="card flex flex-wrap items-center gap-2 border-slate-600 bg-raised p-2.5 shadow-2xl">
        <span className="px-1 text-sm font-bold tabular-nums" data-testid="selected">
          {picked.length} محدد {outside > 0 && <span className="text-xs font-normal text-amber-300">({outside} خارج الفلتر)</span>}
        </span>
        <button type="button" className="btn btn-sm" disabled={!visible.length} onClick={() => select(visible.map((p) => p.id))}>
          <CopyCheck size={13} /> تحديد النتائج ({visible.length})
        </button>
        <button type="button" className="btn btn-sm" disabled={!target.length} onClick={() => setDialog("export")}>
          <Download size={13} /> تصدير
        </button>
        {picked.length > 0 && (
          <>
            <button type="button" className="btn btn-sm" onClick={() => selectOnly([])}>
              إلغاء التحديد
            </button>
            <button type="button" className="btn btn-sm" onClick={() => setDialog("case")}>
              <FolderPlus size={13} /> قضية
            </button>
            <button type="button" className="btn btn-sm" disabled={!!job} onClick={() => void aiReview(picked)} title="يرسل نص المنشورات المحددة (حتى 100) إلى نموذج لغوي ليبدي رأيه">
              <Sparkles size={13} /> رأي ذكي
            </button>
          </>
        )}
        {others.length > 0 && (
          <button
            type="button"
            className="btn btn-sm"
            disabled={!!job}
            title="جلب أحدث منشورات أصحاب المنشورات المحددة"
            onClick={() => {
              void expandAuthors(others);
              scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Users size={13} /> منشورات أصحابها ({others.length})
          </button>
        )}
        {picked.length > 0 && (
          <button type="button" className="btn btn-primary ms-auto" onClick={() => prepareReport(picked)}>
            <Gavel size={15} /> إعداد البلاغ
          </button>
        )}
      </div>
      {dialog === "export" && <ExportDialog posts={target} scope={picked.length ? "المحدد" : "نتائج الفلتر"} onClose={() => setDialog(null)} />}
      {dialog === "case" && <CaseDialog posts={picked} onClose={() => setDialog(null)} />}
    </div>
  );
}
