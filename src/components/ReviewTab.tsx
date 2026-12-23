import { Check, ExternalLink, Gavel, SkipForward, Sparkles, Undo2, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { formatCount, formatDate } from "../lib/format";
import { REPORT_CATEGORIES, reportCategory } from "../lib/report";
import { highlightRegex } from "../lib/text";
import type { Post, Verdict } from "../lib/types";
import { aiReview, decide, prepareReport, suggestedCategory, undoDecision } from "../state/actions";
import { reanalyze } from "../state/analysis";
import { get, go, useStore } from "../state/store";
import { useCopies, useReported, useVisible } from "./hooks";
import { AiNote, Highlight, LEVEL_TONE, levelLabel, Reasons } from "./PostCard";
import { Avatar, Empty, Handle, Progress } from "./ui";

const CHOICES = REPORT_CATEGORIES.filter((c) => c.mode !== "account" && c.id !== "copyright" && c.id !== "takeitdown");

/** مراجعة منشور بعد منشور بلوحة المفاتيح. القائمة هي نتائج الفلتر الحالي التي لم يُتخذ فيها قرار. */
export function ReviewTab() {
  const reported = useReported();
  const copies = useCopies();
  const visible = useVisible(reported, copies);
  const job = useStore((s) => s.job);
  // تُثبَّت القائمة عند البدء حتى لا تتحرك أثناء المراجعة
  const [queue, setQueue] = useState<Post[] | null>(null);
  const [at, setAt] = useState(0);
  const [history, setHistory] = useState<string[]>([]);
  const start = () => {
    const { decisions } = get();
    setQueue(visible.filter((p) => !decisions.has(p.id) && !reported.has(p.id)));
    setAt(0);
    setHistory([]);
  };
  useEffect(() => {
    if (!queue && visible.length) start();
  }, [visible.length]);
  // القرارات تغيّر أوزان الكلمات، فيُعاد التحليل بعد الخروج من المراجعة
  const decided = useRef(false);
  useEffect(
    () => () => {
      if (decided.current) reanalyze();
    },
    [],
  );

  const post = queue?.[at];
  const analysis = useStore((s) => (post ? s.analysis.get(post.id) : undefined));
  const review = useStore((s) => (post ? s.reviews.get(post.id) : undefined));
  const decisions = useStore((s) => s.decisions);
  const [category, setCategory] = useState("");
  useEffect(() => setCategory(post ? (suggestedCategory(post.id) ?? "") : ""), [post, review]);
  const re = useMemo(() => highlightRegex(analysis?.matched ?? []), [analysis]);

  const act = (verdict: Verdict) => {
    if (!post) return;
    decided.current = true;
    decide(post, verdict, verdict === "violation" ? category || null : null);
    setHistory((h) => [...h, post.id]);
    setAt((i) => i + 1);
  };
  const undo = () => {
    const id = history.at(-1);
    if (!id) return;
    undoDecision(id);
    setHistory((h) => h.slice(0, -1));
    setAt((i) => i - 1);
  };
  // يُحدَّث المستمع مع كل عرض مباشرة، فلا يصل ضغط سريع إلى المنشور السابق
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement).closest("input, textarea, select")) return;
      const keys: Record<string, () => void> = { KeyM: () => act("violation"), KeyN: () => act("safe"), KeyS: () => act("skip"), KeyZ: undo, KeyO: () => post && open(post.url, "_blank", "noopener") };
      const f = keys[e.code];
      if (!f) return;
      e.preventDefault();
      f();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  if (!queue)
    return (
      <Empty>
        لا توجد منشورات للمراجعة. استخرج حساباً أو الصق روابط من تبويب{" "}
        <button type="button" className="text-sky-300 underline" onClick={() => go("posts")}>
          المنشورات
        </button>
        .
      </Empty>
    );
  const bad = queue.filter((p) => decisions.get(p.id)?.verdict === "violation");
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm text-slate-400">
        <span data-testid="review-pos">
          {Math.min(at + 1, queue.length)} / {queue.length}
        </span>
        <span>مخالف: {bad.length}</span>
        <button type="button" className="btn btn-sm ms-auto" disabled={!!job || at >= queue.length} onClick={() => void aiReview(queue.slice(at, at + 20))}>
          <Sparkles size={13} /> رأي ذكي للعشرين التالية
        </button>
        <button type="button" className="btn btn-sm" onClick={start}>
          ابدأ من نتائج الفلتر
        </button>
      </div>
      <Progress label="تقدم المراجعة" value={at / Math.max(1, queue.length)} />
      {post ? (
        <article className="card p-5">
          <header className="flex items-center gap-3">
            <Avatar src={post.author.avatar} name={post.author.name} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold">
                <bdi>{post.author.name}</bdi> <Handle name={post.author.handle} />
              </p>
              <p className="text-xs text-slate-400">
                {formatDate(post.createdAt)}
                {post.views !== null && ` · ${formatCount(post.views)} مشاهدة`}
              </p>
            </div>
            {analysis && (
              <span className={`tag font-bold ${LEVEL_TONE[analysis.level]}`}>
                {levelLabel(analysis.level)} {analysis.score > 0 && analysis.score}
              </span>
            )}
          </header>
          <p dir="auto" className="mt-4 max-h-[40vh] overflow-y-auto text-lg leading-9 break-words whitespace-pre-wrap">
            <Highlight text={post.text || "(بدون نص. افتح المنشور لمعاينة الوسائط)"} re={re} />
          </p>
          {post.quote && (
            <blockquote className="mt-3 rounded-xl border border-line px-3 py-2 text-sm leading-7 text-slate-400">
              <Handle name={post.quote.handle} /> {post.quote.text}
            </blockquote>
          )}
          {!!analysis?.score && (
            <div className="mt-4 rounded-xl bg-ink/60 p-3">
              <Reasons analysis={analysis} />
            </div>
          )}
          {review && <AiNote review={review} />}
          <label className="mt-4 block">
            <span className="label">فئة البلاغ إن كان مخالفاً</span>
            <select className="field" value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="">أحددها لاحقاً</option>
              {CHOICES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          </label>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button type="button" className="btn btn-danger py-3" onClick={() => act("violation")}>
              <Check size={16} /> مخالف <kbd className="max-sm:hidden">M</kbd>
            </button>
            <button type="button" className="btn btn-good py-3" onClick={() => act("safe")}>
              <X size={16} /> سليم <kbd className="max-sm:hidden">N</kbd>
            </button>
            <button type="button" className="btn py-3" onClick={() => act("skip")}>
              <SkipForward size={16} /> تخطٍّ <kbd className="max-sm:hidden">S</kbd>
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <button type="button" className="btn btn-sm" disabled={!history.length} onClick={undo}>
              <Undo2 size={13} /> تراجع <kbd className="max-sm:hidden">Z</kbd>
            </button>
            <a className="btn btn-sm" href={post.url} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={13} /> فتح في X <kbd className="max-sm:hidden">O</kbd>
            </a>
          </div>
        </article>
      ) : (
        <div className="card space-y-4 p-6 text-center">
          <p className="font-bold text-emerald-300">{queue.length ? "انتهت المراجعة" : "كل النتائج الحالية راجعتها أو أبلغت عنها"}</p>
          <p className="text-sm text-slate-400">{bad.length ? `قررت أن ${bad.length} منها مخالف: ${summary(bad.map((p) => decisions.get(p.id)?.category ?? null))}` : "لم تحدد أي منشور مخالف في هذه الجولة."}</p>
          <div className="flex justify-center gap-2">
            <button type="button" className="btn" disabled={!history.length} onClick={undo}>
              <Undo2 size={15} /> تراجع عن الأخير
            </button>
            <button type="button" className="btn btn-primary" disabled={!bad.length} onClick={() => prepareReport(bad)}>
              <Gavel size={15} /> جهّز البلاغ ({bad.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function summary(ids: (string | null)[]): string {
  const counts = new Map<string, number>();
  for (const id of ids) {
    const name = (id && reportCategory(id)?.title) || "بلا فئة";
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([n, c]) => `${n} (${c})`).join("، ");
}
