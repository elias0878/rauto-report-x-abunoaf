import { categoryName } from "../analyzer/rules";
import type { Analysis } from "../analyzer/engine";
import { formatDate, isoDate } from "./format";
import { KIND_LABELS, kindOf } from "./parse";
import type { Media, Post } from "./types";

export type AnalysisMap = Map<string, Analysis>;
const reasons = (a?: Analysis) => (a?.score ? a.categories.map((c) => `${categoryName(c.id)}: ${c.hits.map((h) => h.term).join("، ")}`).join(" | ") : "");

export const toLinks = (posts: Post[]) => posts.map((p) => p.url).join("\n");

export const toText = (posts: Post[]) =>
  `أرشيف منشورات X — العدد: ${posts.length} — تاريخ التصدير: ${new Date().toISOString()}\n${"=".repeat(60)}\n\n` +
  posts
    .map(
      (p, i) =>
        `[${i + 1}] ${p.url}\nالكاتب: ${p.author.name} (@${p.author.handle}) — ${KIND_LABELS[kindOf(p)]}\nالتاريخ: ${formatDate(p.createdAt)} (${isoDate(p.createdAt)})\n` +
        `إعجابات ${p.likes} | إعادة نشر ${p.reposts} | ردود ${p.replies} | مشاهدات ${p.views ?? "—"}\nالنص:\n${p.text || "(بدون نص)"}\n` +
        (p.media.length ? `الوسائط:\n${p.media.map((m) => m.url).join("\n")}\n` : ""),
    )
    .join("\n");

const cell = (v: unknown) => {
  let s = String(v ?? "");
  // يمنع برامج الجداول من تنفيذ النص كمعادلة
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};
export const toCsv = (rows: unknown[][]) => "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
export const postsCsv = (posts: Post[], analysis: AnalysisMap) =>
  toCsv([
    ["#", "الرابط", "المعرّف", "الكاتب", "النوع", "النص", "إعجابات", "إعادة نشر", "ردود", "مشاهدات", "التاريخ", "اللغة", "وسائط", "درجة التحليل", "أسباب التحليل", "لم يعد متاحاً منذ"],
    ...posts.map((p, i) => [
      i + 1,
      p.url,
      `ID ${p.id}`,
      p.author.handle,
      KIND_LABELS[kindOf(p)],
      p.text,
      p.likes,
      p.reposts,
      p.replies,
      p.views ?? "",
      isoDate(p.createdAt),
      p.lang,
      p.media.map((m) => m.url).join(" "),
      analysis.get(p.id)?.score ?? "",
      reasons(analysis.get(p.id)),
      p.goneAt ? isoDate(p.goneAt) : "",
    ]),
  ]);

export const toJson = (posts: Post[]) => JSON.stringify({ app: "x-report-desk", version: 1, exportedAt: new Date().toISOString(), tweets: posts }, null, 2);

/** يقرأ ملفات هذه الأداة، ومنها ملفات محلل الإصدار الأول (قائمة items أو tweets). */
export function parsePostsJson(text: string): Post[] {
  const data = JSON.parse(text);
  const list: any[] = Array.isArray(data) ? data : (data?.tweets ?? data?.posts ?? data?.items ?? data?.results);
  if (!Array.isArray(list)) throw new Error("bad format");
  const https = (v: unknown) => (typeof v === "string" && v.startsWith("https://") ? v : "");
  const num = (v: unknown) => Number(v) || 0;
  const out: Post[] = [];
  for (const raw of list) {
    const x = raw?.tweet ?? raw;
    const link = String(x?.url ?? x?.link ?? "").match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/i);
    const id = /^\d+$/.test(String(x?.id)) ? String(x.id) : link?.[2];
    const handle = String((typeof x?.author === "string" ? x.author : x?.author?.handle) ?? x?.handle ?? link?.[1] ?? "").replace(/^@/, "");
    if (!id || !/^[A-Za-z0-9_]{1,15}$/.test(handle)) continue;
    out.push({
      id,
      url: `https://x.com/${handle}/status/${id}`,
      text: String(x.text ?? ""),
      createdAt: num(x.createdAt),
      author: { handle, name: String(x.author?.name ?? handle), avatar: https(x.author?.avatar) },
      likes: num(x.likes),
      reposts: num(x.reposts),
      replies: num(x.replies),
      quotes: num(x.quotes),
      views: typeof x.views === "number" ? x.views : null,
      lang: String(x.lang ?? ""),
      sensitive: !!x.sensitive,
      media: (Array.isArray(x.media) ? x.media : []).filter((m: Media) => https(m?.url)).map((m: Media) => ({ type: m.type === "video" || m.type === "gif" ? m.type : "photo", url: m.url, thumb: https(m.thumb) })),
      replyTo: x.replyTo?.handle ? { handle: String(x.replyTo.handle), id: String(x.replyTo.id ?? "") } : null,
      quote: x.quote?.handle ? { handle: String(x.quote.handle), url: https(x.quote.url), text: String(x.quote.text ?? "") } : null,
      repostedBy: x.repostedBy ? String(x.repostedBy) : null,
      owner: x.owner ? String(x.owner).toLowerCase() : null,
      ...(x.firstSeen ? { firstSeen: num(x.firstSeen) } : {}),
      ...(x.lastSeen ? { lastSeen: num(x.lastSeen) } : {}),
      ...(x.goneAt ? { goneAt: num(x.goneAt) } : {}),
    });
  }
  return out;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const toHtml = (posts: Post[], title: string) =>
  `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#111}
article{border:1px solid #ccc;border-radius:8px;padding:12px 16px;margin:12px 0;break-inside:avoid}
.text{white-space:pre-wrap;line-height:1.8}.meta{color:#666;font-size:13px}h3{margin:0}a{word-break:break-all}</style>
<h1>${esc(title)} — ${posts.length} منشور</h1><p class="meta">تاريخ الإنشاء: <span dir="ltr">${new Date().toISOString()}</span></p>
${posts
  .map(
    (p, i) => `<article>
<h3>${i + 1}. ${esc(p.author.name)} <span dir="ltr">@${esc(p.author.handle)}</span></h3>
<p class="meta">${esc(formatDate(p.createdAt))} — <span dir="ltr">${esc(isoDate(p.createdAt))}</span></p>
<p class="text" dir="auto">${esc(p.text || "(بدون نص)")}</p>
<p dir="ltr"><a href="${esc(p.url)}">${esc(p.url)}</a></p>
${p.goneAt ? `<p class="meta">لم يعد متاحاً منذ ${esc(formatDate(p.goneAt))}</p>` : ""}${p.media.map((m) => `<p dir="ltr" class="meta">${esc(m.url)}</p>`).join("")}
</article>`,
  )
  .join("\n")}</html>`;

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${type};charset=utf-8` }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const box = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
    box.style.cssText = "position:fixed;opacity:0";
    document.body.append(box);
    box.select();
    const ok = document.execCommand("copy");
    box.remove();
    return ok;
  }
}
