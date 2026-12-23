import { Check, Copy, EyeOff, ExternalLink, Heart, MessageCircle, Repeat2, Sparkles, X as XIcon } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { LEVELS, type Analysis, type Level } from "../analyzer/engine";
import { categoryName } from "../analyzer/rules";
import { formatCount, formatDate } from "../lib/format";
import { KIND_LABELS, kindOf } from "../lib/parse";
import { reportCategory } from "../lib/report";
import { highlightRegex } from "../lib/text";
import type { AiReview, Post } from "../lib/types";
import { useStore } from "../state/store";
import { Avatar, Handle } from "./ui";

export const LEVEL_TONE: Record<Level, string> = {
  critical: "bg-rose-500/20 text-rose-200",
  high: "bg-orange-500/20 text-orange-200",
  medium: "bg-amber-500/20 text-amber-200",
  low: "bg-slate-500/20 text-slate-300",
  clean: "bg-emerald-500/15 text-emerald-300",
};
export const levelLabel = (l: Level) => LEVELS.find((x) => x.id === l)!.label;

export function Highlight({ text, re }: { text: string; re: RegExp | null }) {
  if (!re) return text;
  return text.split(re).map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part));
}

export function Reasons({ analysis }: { analysis: Analysis }) {
  return (
    <ul className="space-y-1 text-xs leading-6 text-slate-400">
      {analysis.categories.map((c) => (
        <li key={c.id}>
          <span className="font-bold text-slate-300">{categoryName(c.id)}:</span> {c.hits.map((h) => h.term).join("، ")}
        </li>
      ))}
    </ul>
  );
}

const AI_VERDICT = { violation: "مخالف", safe: "سليم", unsure: "غير واضح" };
export function AiNote({ review }: { review: AiReview }) {
  const category = review.category && reportCategory(review.category)?.title;
  return (
    <p className="mt-2 flex items-start gap-2 rounded-lg bg-violet-500/10 px-2.5 py-1.5 text-xs leading-6 text-violet-200">
      <Sparkles size={13} className="mt-1.5 shrink-0" />
      <span>
        <b>
          رأي النموذج: {AI_VERDICT[review.verdict]}
          {category && ` (${category})`} · ثقة {review.confidence}%.
        </b>{" "}
        {review.reason}
      </span>
    </p>
  );
}

function MediaRow({ post, blur }: { post: Post; blur: boolean }) {
  const [open, setOpen] = useState(false);
  if (!post.media.length) return null;
  const hidden = blur && !open;
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      {post.media.slice(0, 4).map((m) =>
        hidden ? (
          // لا تُحمَّل الصورة أصلاً حتى يطلبها المستخدم
          <button key={m.url} type="button" onClick={() => setOpen(true)} className="flex h-24 w-32 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-raised text-xs text-slate-400">
            <EyeOff size={16} /> {m.type === "photo" ? "إظهار الصورة" : "إظهار الفيديو"}
          </button>
        ) : (
          <a key={m.url} href={m.url} target="_blank" rel="noopener noreferrer" className="relative block h-24 w-32 overflow-hidden rounded-xl border border-line bg-raised">
            {m.thumb && <img src={m.thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />}
            {m.type !== "photo" && <span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[11px]">فيديو</span>}
          </a>
        ),
      )}
    </div>
  );
}

interface Props {
  post: Post;
  reported: boolean;
  copies: number;
  keywords: string[];
  onToggle?: (id: string) => void;
  onReplies?: (post: Post) => void;
}
export const PostCard = memo(function PostCard({ post, reported, copies, keywords, onToggle, onReplies }: Props) {
  const selected = useStore((s) => s.selected.has(post.id));
  const analysis = useStore((s) => s.analysis.get(post.id));
  const review = useStore((s) => s.reviews.get(post.id));
  const decision = useStore((s) => s.decisions.get(post.id));
  const blur = useStore((s) => s.settings.blur);
  const [why, setWhy] = useState(false);
  const re = useMemo(() => highlightRegex([...keywords, ...(analysis?.score ? analysis.matched : [])]), [keywords, analysis]);
  const kind = kindOf(post);
  const flagged = !!analysis && analysis.score > 0;
  return (
    <article className={`card p-4 transition-colors ${selected ? "border-sky-500 bg-sky-500/5" : ""}`} data-post={post.id}>
      <header className="flex items-start gap-3">
        {onToggle && <input type="checkbox" className="mt-3 size-5 shrink-0 accent-sky-500" checked={selected} onChange={() => onToggle(post.id)} aria-label={`تحديد منشور @${post.author.handle}`} />}
        <Avatar src={post.author.avatar} name={post.author.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold">
            <bdi>{post.author.name}</bdi> <Handle name={post.author.handle} />
          </p>
          <p className="text-xs text-slate-400">
            {formatDate(post.createdAt)} · {KIND_LABELS[kind]}
            {kind === "repost" && post.repostedBy && (
              <>
                {" "}
                بواسطة <Handle name={post.repostedBy} />
              </>
            )}
          </p>
        </div>
        {analysis && (
          <button type="button" onClick={() => setWhy(!why)} disabled={!flagged} aria-expanded={flagged ? why : undefined} className={`tag shrink-0 font-bold ${LEVEL_TONE[analysis.level]}`}>
            {levelLabel(analysis.level)}
            {flagged && <span className="tabular-nums">{analysis.score}</span>}
          </button>
        )}
      </header>

      {post.replyTo && (
        <p className="mt-2 text-xs text-slate-500">
          رد على <Handle name={post.replyTo.handle} />
        </p>
      )}
      <p dir="auto" className="mt-2 text-[15px] leading-8 break-words whitespace-pre-wrap">
        <Highlight text={post.text || "(بدون نص)"} re={re} />
      </p>
      {post.quote && (
        <blockquote className="mt-2 rounded-xl border border-line px-3 py-2 text-sm leading-7 text-slate-400">
          <Handle name={post.quote.handle} />
          <p dir="auto" className="line-clamp-4 break-words">
            {post.quote.text}
          </p>
        </blockquote>
      )}
      <MediaRow post={post} blur={blur} />
      {why && analysis && (
        <div className="mt-3 rounded-xl bg-ink/60 p-3">
          <Reasons analysis={analysis} />
        </div>
      )}
      {review && <AiNote review={review} />}

      <footer className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1" title="ردود">
          <MessageCircle size={13} /> {formatCount(post.replies)}
        </span>
        <span className="inline-flex items-center gap-1" title="إعادة نشر">
          <Repeat2 size={14} /> {formatCount(post.reposts)}
        </span>
        <span className="inline-flex items-center gap-1" title="إعجابات">
          <Heart size={13} /> {formatCount(post.likes)}
        </span>
        {post.views !== null && <span>{formatCount(post.views)} مشاهدة</span>}
        {post.goneAt && (
          <span className="tag bg-rose-500/15 text-rose-200" title={`لوحظ ${formatDate(post.goneAt)}`}>
            لم يعد متاحاً
          </span>
        )}
        {copies > 0 && (
          <span className="tag bg-fuchsia-500/15 text-fuchsia-200">
            <Copy size={11} /> نص مكرر {copies} مرات
          </span>
        )}
        {reported && <span className="tag bg-sky-500/15 text-sky-200">سبق الإبلاغ</span>}
        {decision?.verdict === "violation" && (
          <span className="tag bg-rose-500/15 text-rose-200">
            <Check size={11} /> قررت: مخالف
          </span>
        )}
        {decision?.verdict === "safe" && (
          <span className="tag bg-emerald-500/15 text-emerald-200">
            <XIcon size={11} /> قررت: سليم
          </span>
        )}
        <span className="ms-auto flex gap-2">
          {onReplies && post.replies > 0 && (
            <button type="button" className="btn btn-sm" onClick={() => onReplies(post)}>
              الردود
            </button>
          )}
          <a className="btn btn-sm" href={post.url} target="_blank" rel="noopener noreferrer">
            <ExternalLink size={12} /> فتح في X
          </a>
        </span>
      </footer>
    </article>
  );
});
