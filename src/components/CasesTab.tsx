import { Download, FolderOpen, FolderPlus, Gavel, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { formatDate } from "../lib/format";
import type { CaseFile } from "../lib/types";
import { createCase, deleteCase, openCase, prepareReport, saveCase } from "../state/actions";
import { useStore } from "../state/store";
import { ExportDialog } from "./dialogs";
import { useReported } from "./hooks";
import { Confirm, Empty, Handle } from "./ui";

export function CasesTab() {
  const cases = useStore((s) => s.cases);
  const [title, setTitle] = useState("");
  return (
    <div className="space-y-4">
      <form
        className="card flex gap-2 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          createCase(title.trim(), []);
          setTitle("");
        }}
      >
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="اسم القضية، مثل: حملة إساءة ضد …" aria-label="اسم القضية" />
        <button type="submit" className="btn btn-primary shrink-0" disabled={!title.trim()}>
          <FolderPlus size={15} /> قضية جديدة
        </button>
      </form>
      {cases.length ? cases.map((c) => <CaseCard key={c.id} item={c} />) : <Empty>القضية تجمع منشورات من عدة حسابات في موضوع واحد مع ملاحظاتك. حدد منشورات ثم اضغط «قضية» لإضافتها.</Empty>}
    </div>
  );
}

function CaseCard({ item }: { item: CaseFile }) {
  const reported = useReported();
  const done = useMemo(() => item.posts.filter((p) => reported.has(p.id)).length, [item.posts, reported]);
  const [note, setNote] = useState(item.note);
  const [dialog, setDialog] = useState<"export" | "delete" | null>(null);
  const none = !item.posts.length;
  const report = () => {
    openCase(item);
    prepareReport(item.posts.filter((p) => !reported.has(p.id)));
  };
  return (
    <article className="card space-y-3 p-4">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <h2 className="font-bold">{item.title}</h2>
        <p className="text-xs text-slate-400">
          {item.posts.length} منشور · {item.accounts.length} حساب · أُبلغ عن {done} · آخر تعديل {formatDate(item.updatedAt)}
        </p>
      </div>
      {item.accounts.length > 0 && (
        <p className="flex flex-wrap gap-2 text-xs">
          {item.accounts.slice(0, 20).map((a) => (
            <Handle key={a} name={a} />
          ))}
        </p>
      )}
      <textarea className="field min-h-20" dir="auto" value={note} onChange={(e) => setNote(e.target.value)} onBlur={() => note !== item.note && saveCase({ ...item, note })} placeholder="ملاحظات القضية (تُحفظ تلقائياً)" aria-label={`ملاحظات ${item.title}`} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-sm" disabled={none} onClick={() => openCase(item)}>
          <FolderOpen size={13} /> فتح المنشورات
        </button>
        <button type="button" className="btn btn-sm" disabled={none} onClick={() => setDialog("export")}>
          <Download size={13} /> تصدير
        </button>
        <button type="button" className="btn btn-sm btn-primary" disabled={none || done === item.posts.length} onClick={report}>
          <Gavel size={13} /> جهّز البلاغ
        </button>
        <button type="button" className="btn btn-sm btn-danger ms-auto" onClick={() => setDialog("delete")}>
          <Trash2 size={13} /> حذف
        </button>
      </div>
      {dialog === "export" && <ExportDialog posts={item.posts} scope={item.title} onClose={() => setDialog(null)} />}
      {dialog === "delete" && <Confirm title="حذف القضية" text={`ستُحذف القضية «${item.title}» وملاحظاتها من هذا المتصفح. منشوراتها المحفوظة في الأرشيف لا تتأثر.`} action="حذف القضية" onConfirm={() => deleteCase(item.id)} onClose={() => setDialog(null)} />}
    </article>
  );
}
