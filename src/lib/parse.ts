import type { Post, PostKind } from "./types";

/** اسم الحساب من @name أو رابط x.com، أو null إن لم يكن صالحاً. */
export function parseHandle(value: string): string | null {
  let s = value.trim();
  const url = s.match(/^(?:https?:\/\/)?(?:www\.|mobile\.)?(?:x|twitter)\.com\/([^/?#\s]+)/i);
  if (url) s = url[1];
  s = s.replace(/^@/, "");
  return /^[A-Za-z0-9_]{1,15}$/.test(s) ? s : null;
}

/** معرّفات المنشورات من روابط أو أرقام ملصقة. */
export function parsePostIds(value: string): string[] {
  const ids = new Set<string>();
  for (const m of value.matchAll(/status(?:es)?\/(\d{1,20})/g)) ids.add(m[1]);
  for (const part of value.split(/[\s,،]+/)) if (/^\d{8,20}$/.test(part)) ids.add(part);
  return [...ids];
}

export const KIND_LABELS: Record<PostKind, string> = {
  original: "منشور أصلي",
  reply: "رد",
  quote: "اقتباس",
  repost: "إعادة نشر",
  context: "سياق (حسابات أخرى)",
};

export function kindOf(p: Post): PostKind {
  if (p.owner && p.author.handle.toLowerCase() !== p.owner) return p.repostedBy?.toLowerCase() === p.owner ? "repost" : "context";
  if (p.replyTo) return "reply";
  return p.quote ? "quote" : "original";
}

/** يدمج منشورات جديدة في قائمة: يحدّث الأرقام ويُبقي تاريخ أول ظهور. */
export function mergePosts(list: Post[], incoming: Post[], now = Date.now()): { list: Post[]; added: number; changed: Post[] } {
  const byId = new Map(list.map((p) => [p.id, p]));
  const changed = new Map<string, Post>();
  let added = 0;
  for (const p of incoming) {
    const old = byId.get(p.id);
    if (!old) added++;
    const next: Post = {
      ...p,
      views: p.views ?? old?.views ?? null,
      owner: old?.owner ?? p.owner,
      repostedBy: p.repostedBy ?? old?.repostedBy ?? null,
      firstSeen: old?.firstSeen ?? p.firstSeen ?? now,
      lastSeen: Math.max(old?.lastSeen ?? 0, p.lastSeen ?? now),
      goneAt: p.goneAt ?? null,
    };
    byId.set(p.id, next);
    changed.set(p.id, next);
  }
  return { list: [...byId.values()], added, changed: [...changed.values()] };
}
