import { Copy, Download, FolderPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getReplies, isAbort } from "../lib/api";
import { copyText, download, postsCsv, toHtml, toJson, toLinks, toText } from "../lib/exports";
import { errorText, fileStamp } from "../lib/format";
import type { Post } from "../lib/types";
import { addPosts, addToCase, createCase, select } from "../state/actions";
import { get, useStore } from "../state/store";
import { toast } from "../state/toast";
import { PostCard } from "./PostCard";
import { Empty, Modal, Note } from "./ui";

const FORMATS = [
  { id: "txt", label: "روابط فقط (TXT)", type: "text/plain", make: toLinks },
  { id: "text", label: "نصوص كاملة (TXT)", type: "text/plain", make: toText },
  { id: "csv", label: "جدول مع التحليل (CSV)", type: "text/csv", make: (p: Post[]) => postsCsv(p, get().analysis) },
  { id: "json", label: "JSON (يمكن استيراده لاحقاً)", type: "application/json", make: toJson },
  { id: "html", label: "ملف أدلة للعرض والطباعة (HTML)", type: "text/html", make: (p: Post[]) => toHtml(p, "ملف أدلة") },
];
export function ExportDialog({ posts, scope, onClose }: { posts: Post[]; scope: string; onClose: () => void }) {
  return (
    <Modal title={`تصدير ${posts.length} منشور (${scope})`} onClose={onClose}>
      <ul className="space-y-2">
        {FORMATS.map((f) => (
          <li key={f.id} className="flex items-center gap-2 rounded-xl border border-line p-3 text-sm">
            <span className="flex-1">{f.label}</span>
            {f.id !== "html" && (
              <button type="button" className="btn btn-sm" onClick={async () => ((await copyText(f.make(posts))) ? toast("نُسخ") : toast("تعذّر النسخ", false))}>
                <Copy size={13} /> نسخ
              </button>
            )}
            <button type="button" className="btn btn-sm btn-primary" onClick={() => download(`x-posts-${fileStamp()}.${f.id === "text" ? "txt" : f.id}`, f.make(posts), f.type)}>
              <Download size={13} /> تنزيل
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

export function RepliesDialog({ post, reported, onClose }: { post: Post; reported: Set<string>; onClose: () => void }) {
  const [replies, setReplies] = useState<Post[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const controller = useRef<AbortController>(undefined);
  const load = async (from: string | null) => {
    controller.current?.abort();
    const c = (controller.current = new AbortController());
    setState("loading");
    try {
      const page = await getReplies(post.id, from, c.signal);
      setReplies((old) => [...new Map([...(from ? old : []), ...page.posts].map((p) => [p.id, p])).values()]);
      setCursor(page.posts.length ? page.cursor : null);
      setState("ready");
    } catch (e) {
      if (isAbort(e)) return;
      setError(errorText(e));
      setState("error");
    }
  };
  useEffect(() => {
    void load(null);
    return () => controller.current?.abort();
  }, [post.id]);
  const add = (list: Post[]) => {
    addPosts(list.map((p) => ({ ...p, owner: null })));
    select(list.map((p) => p.id));
    toast(`أُضيف وحُدد ${list.length} رد`);
    onClose();
  };
  return (
    <Modal title={`الردود على @${post.author.handle}`} onClose={onClose} wide>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-sm btn-primary" disabled={!picked.size} onClick={() => add(replies.filter((r) => picked.has(r.id)))}>
          أضف المحدد ({picked.size})
        </button>
        <button type="button" className="btn btn-sm" disabled={!replies.length} onClick={() => add(replies)}>
          أضف الكل ({replies.length})
        </button>
      </div>
      <div className="space-y-3">
        {replies.map((r) => (
          <label key={r.id} className="flex cursor-pointer items-start gap-2">
            <input
              type="checkbox"
              className="mt-6 size-5 shrink-0 accent-sky-500"
              checked={picked.has(r.id)}
              onChange={() =>
                setPicked((s) => {
                  const n = new Set(s);
                  if (!n.delete(r.id)) n.add(r.id);
                  return n;
                })
              }
            />
            <span className="min-w-0 flex-1">
              <PostCard post={r} reported={reported.has(r.id)} copies={0} keywords={[]} />
            </span>
          </label>
        ))}
        {state === "loading" && <p className="py-4 text-center text-sm text-slate-400">جارٍ جلب الردود…</p>}
        {state === "error" && (
          <Note tone="error">
            {error}{" "}
            <button type="button" className="font-bold underline" onClick={() => load(cursor)}>
              إعادة المحاولة
            </button>
          </Note>
        )}
        {state === "ready" && !replies.length && <Empty>لا توجد ردود ظاهرة لهذا المنشور.</Empty>}
        {state === "ready" && cursor && (
          <button type="button" className="btn w-full" onClick={() => load(cursor)}>
            جلب المزيد من الردود
          </button>
        )}
      </div>
    </Modal>
  );
}

export function CaseDialog({ posts, onClose }: { posts: Post[]; onClose: () => void }) {
  const cases = useStore((s) => s.cases);
  const [title, setTitle] = useState("");
  return (
    <Modal title={`إضافة ${posts.length} منشور إلى قضية`} onClose={onClose}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          createCase(title.trim(), posts);
          toast("أُنشئت القضية");
          onClose();
        }}
      >
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اسم قضية جديدة" aria-label="اسم قضية جديدة" />
        <button type="submit" className="btn btn-primary shrink-0" disabled={!title.trim()}>
          <FolderPlus size={15} /> إنشاء
        </button>
      </form>
      {cases.length > 0 && (
        <ul className="mt-4 space-y-2">
          {cases.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="btn w-full justify-between"
                onClick={() => {
                  const n = addToCase(c, posts);
                  toast(n ? `أُضيف ${n} منشور إلى «${c.title}»` : "المنشورات موجودة في القضية مسبقاً");
                  onClose();
                }}
              >
                <span>{c.title}</span>
                <span className="font-normal text-slate-400">{c.posts.length} منشور</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
