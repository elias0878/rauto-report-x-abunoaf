import type { Analysis, Level } from "../analyzer/engine";
import { kindOf } from "./parse";
import { fingerprint, normalizeArabic, splitKeywords } from "./text";
import type { AiReview, Decision, Post, PostKind } from "./types";

export const DEFAULT_KINDS: PostKind[] = ["original", "reply", "quote", "repost"];
export interface Filters {
  query: string;
  keywords: string;
  kinds: PostKind[];
  media: "all" | "with" | "without" | "photo" | "video";
  lang: string;
  author: string;
  minLikes: string;
  minReposts: string;
  minReplies: string;
  minViews: string;
  from: string;
  to: string;
  reported: "all" | "new" | "reported";
  level: "all" | "flagged" | Level;
  category: string;
  state: "all" | "gone" | "copied" | "undecided" | "violation" | "safe" | "ai";
  sort: "date" | "likes" | "reposts" | "replies" | "views" | "score";
  dir: "asc" | "desc";
}
export const DEFAULT_FILTERS: Filters = {
  query: "",
  keywords: "",
  kinds: DEFAULT_KINDS,
  media: "all",
  lang: "",
  author: "",
  minLikes: "",
  minReposts: "",
  minReplies: "",
  minViews: "",
  from: "",
  to: "",
  reported: "all",
  level: "all",
  category: "",
  state: "all",
  sort: "date",
  dir: "desc",
};

/** عدد الفلاتر المفعّلة، عدا الترتيب. */
export function activeFilters(f: Filters): number {
  return (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).filter((k) =>
    k === "sort" || k === "dir" ? false : k === "kinds" ? f.kinds.length !== DEFAULT_KINDS.length || f.kinds.includes("context") : f[k] !== DEFAULT_FILTERS[k],
  ).length;
}

const searchable = new WeakMap<Post, string>();
const textOf = (p: Post) => {
  let t = searchable.get(p);
  if (t === undefined) searchable.set(p, (t = normalizeArabic(`${p.text} ${p.url} ${p.author.name} @${p.author.handle}`)));
  return t;
};
const bodies = new WeakMap<Post, string>();
const bodyOf = (p: Post) => {
  let t = bodies.get(p);
  if (t === undefined) bodies.set(p, (t = normalizeArabic(p.text)));
  return t;
};

export const FLAG_MIN = 22;
export interface FilterContext {
  reported: Set<string>;
  analysis: Map<string, Analysis>;
  decisions: Map<string, Decision>;
  reviews: Map<string, AiReview>;
  copies: Map<string, number>;
}

export function filterPosts(posts: Post[], f: Filters, ctx: FilterContext): Post[] {
  const query = normalizeArabic(f.query).trim();
  const words = splitKeywords(f.keywords).map(normalizeArabic);
  const from = f.from ? new Date(`${f.from}T00:00:00`).getTime() : -Infinity;
  const to = f.to ? new Date(`${f.to}T23:59:59.999`).getTime() : Infinity;
  const min = (v: string) => (v === "" ? -Infinity : Number(v));
  const [likes, reposts, replies, views] = [f.minLikes, f.minReposts, f.minReplies, f.minViews].map(min);
  const out = posts.filter((p) => {
    if (!f.kinds.includes(kindOf(p))) return false;
    if (f.author && p.author.handle !== f.author) return false;
    if (f.lang && p.lang !== f.lang) return false;
    if (f.media === "with" && !p.media.length) return false;
    if (f.media === "without" && p.media.length) return false;
    if (f.media === "photo" && !p.media.some((m) => m.type === "photo")) return false;
    if (f.media === "video" && !p.media.some((m) => m.type !== "photo")) return false;
    if (p.likes < likes || p.reposts < reposts || p.replies < replies || (p.views ?? 0) < views) return false;
    if (p.createdAt < from || p.createdAt > to) return false;
    if (f.reported !== "all" && ctx.reported.has(p.id) !== (f.reported === "reported")) return false;
    const a = ctx.analysis.get(p.id);
    if (f.level === "flagged" ? (a?.score ?? 0) < FLAG_MIN : f.level !== "all" && a?.level !== f.level) return false;
    if (f.category && !a?.categories.some((c) => c.id === f.category)) return false;
    if (f.state === "gone" && !p.goneAt) return false;
    if (f.state === "copied" && !ctx.copies.has(p.id)) return false;
    if (f.state === "undecided" && ctx.decisions.has(p.id)) return false;
    if ((f.state === "violation" || f.state === "safe") && ctx.decisions.get(p.id)?.verdict !== f.state) return false;
    if (f.state === "ai" && ctx.reviews.get(p.id)?.verdict !== "violation") return false;
    if (query && !textOf(p).includes(query)) return false;
    return !words.length || words.some((w) => bodyOf(p).includes(w));
  });
  const value = (p: Post) => (f.sort === "date" ? p.createdAt : f.sort === "score" ? (ctx.analysis.get(p.id)?.score ?? 0) : (p[f.sort] ?? 0));
  const sign = f.dir === "desc" ? -1 : 1;
  return out.sort((a, b) => sign * (value(a) - value(b)) || b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
}

/** منشورات بنص متطابق من حسابين مختلفين أو أكثر، أو مكررة ثلاث مرات من حساب واحد: علامة حملة منسّقة أو سبام. */
export function findCopies(posts: Post[]): Map<string, number> {
  const groups = new Map<string, Post[]>();
  for (const p of posts) {
    const kind = kindOf(p);
    if (kind === "repost") continue;
    const key = fingerprint(p.text);
    if (key.length < 25) continue;
    const g = groups.get(key);
    if (g) g.push(p);
    else groups.set(key, [p]);
  }
  const out = new Map<string, number>();
  for (const g of groups.values()) if (g.length >= 3 || new Set(g.map((p) => p.author.handle)).size >= 2) for (const p of g) out.set(p.id, g.length);
  return out;
}
