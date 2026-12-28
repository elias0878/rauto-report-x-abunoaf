import { Download, FolderOpen, RefreshCw, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import * as db from "../lib/db";
import { download, toCsv } from "../lib/exports";
import { fileStamp, formatCount, formatDate, isoDate } from "../lib/format";
import { reportCategory } from "../lib/report";
import type { ProfileRecord } from "../lib/types";
import { extractAccount, openArchive, removeLog } from "../state/actions";
import { go, set, useStore } from "../state/store";
import { Avatar, Confirm, Empty, Handle } from "./ui";

const title = (id: string) => reportCategory(id)?.title ?? id;
const LOG_VISIBLE = 300;

export function LogTab() {
  const log = useStore((s) => s.log);
  const imports = useStore((s) => s.sync.imports);
  const busy = useStore((s) => !!s.job);
  const [records, setRecords] = useState<ProfileRecord[] | null>(null);
  const [loose, setLoose] = useState(0);
  const [ask, setAsk] = useState<{ title: string; text: string; action: string; run: () => void } | null>(null);
  const load = async () => {
    const [list, n] = await Promise.all([db.getAll<ProfileRecord>("profiles"), db.countPosts(db.LOOSE)]);
    setRecords(list.sort((a, b) => b.savedAt - a.savedAt));
    setLoose(n);
  };
  useEffect(() => {
    load().catch(() => setRecords([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imports]);
  const removeArchive = async (key: string) => {
    await db.removeAccount(key);
    await load();
  };
  const exportLog = () =>
    download(
      `report-log-${fileStamp()}.csv`,
      toCsv([["التاريخ", "الفئة", "الحساب", "الطريقة", "عدد الروابط", "الروابط"], ...log.map((e) => [isoDate(e.date), title(e.categoryId), e.handle, e.method === "form" ? "نموذج" : "من داخل X", e.links.length, e.links.join(" ")])]),
      "text/csv",
    );

  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-3 font-bold">أرشيف الحسابات</h2>
        {records && !records.length && !loose && <Empty>كل حساب تستخرجه يُحفظ هنا تلقائياً ويتراكم مع كل تحديث.</Empty>}
        <ul className="space-y-2">
          {records?.map((r) => (
            <li key={r.key} className="card flex flex-wrap items-center gap-3 p-3" data-archive={r.key}>
              <Avatar src={r.profile.avatar} name={r.profile.name} size={36} />
              <div className="min-w-48 flex-1">
                <p className="truncate text-sm font-bold">
                  <bdi>{r.profile.name}</bdi> <Handle name={r.profile.handle} />
                </p>
                <p className="text-xs text-slate-400">
                  {formatCount(r.count)} منشور · آخر تحديث {formatDate(r.savedAt)}
                </p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void openArchive(r).then(() => go("posts"))}>
                <FolderOpen size={13} /> فتح
              </button>
              <button
                type="button"
                className="btn btn-sm"
                disabled={busy}
                onClick={() => {
                  go("posts");
                  void extractAccount(r.profile.handle, "deep", true);
                }}
              >
                <RefreshCw size={13} /> تحديث
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                aria-label={`حذف أرشيف ${r.profile.handle}`}
                onClick={() => setAsk({ title: "حذف أرشيف الحساب", text: `سيُحذف أرشيف @${r.profile.handle} (${r.count} منشور) من هذا المتصفح، ومنه ما لم يعد متاحاً على X. لا يمكن التراجع.`, action: "حذف الأرشيف", run: () => void removeArchive(r.key) })}
              >
                <Trash2 size={13} />
              </button>
            </li>
          ))}
          {loose > 0 && (
            <li className="card flex flex-wrap items-center gap-3 p-3">
              <div className="min-w-48 flex-1">
                <p className="text-sm font-bold">منشورات متفرقة</p>
                <p className="text-xs text-slate-400">{formatCount(loose)} منشور من الروابط والبحث والاستيراد</p>
              </div>
              <button type="button" className="btn btn-sm" onClick={() => void openArchive(null).then(() => go("posts"))}>
                <FolderOpen size={13} /> فتح
              </button>
              <button type="button" className="btn btn-sm btn-danger" aria-label="حذف المنشورات المتفرقة" onClick={() => setAsk({ title: "حذف المنشورات المتفرقة", text: `ستُحذف المنشورات المتفرقة (${loose}) من هذا المتصفح. لا يمكن التراجع.`, action: "حذف", run: () => void removeArchive(db.LOOSE) })}>
                <Trash2 size={13} />
              </button>
            </li>
          )}
        </ul>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="font-bold">سجل البلاغات</h2>
          <button type="button" className="btn btn-sm ms-auto" disabled={!log.length} onClick={exportLog}>
            <Download size={13} /> تصدير CSV
          </button>
          <button
            type="button"
            className="btn btn-sm btn-danger"
            disabled={!log.length}
            onClick={() => setAsk({ title: "مسح سجل البلاغات", text: `سيُحذف السجل كاملاً (${log.length})، ولن تعرف الأداة بعدها ما سبق أن أبلغت عنه. لا يمكن التراجع.`, action: "مسح السجل", run: () => set({ log: [] }) })}
          >
            <Trash2 size={13} /> مسح السجل
          </button>
        </div>
        {log.length ? (
          <ul className="space-y-2">
            {log.slice(0, LOG_VISIBLE).map((e) => (
              <li key={e.id} className="card p-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <b>{title(e.categoryId)}</b>
                  <Handle name={e.handle} />
                  <span className="text-xs text-slate-400">
                    {formatDate(e.date)} · {e.method === "form" ? "نموذج" : "من داخل X"} · {e.links.length} رابط
                  </span>
                  <button type="button" className="btn btn-sm ms-auto" aria-label="حذف السجل" onClick={() => removeLog(e.id)}>
                    <Trash2 size={13} />
                  </button>
                </div>
                <details className="mt-1 text-xs text-slate-400">
                  <summary>الروابط</summary>
                  <ul dir="ltr" className="mt-1 text-left break-all">
                    {e.links.map((l) => (
                      <li key={l}>
                        <a className="hover:text-sky-300" href={l} target="_blank" rel="noopener noreferrer">
                          {l}
                        </a>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
            {log.length > LOG_VISIBLE && <li className="text-center text-xs text-slate-400">يظهر أحدث {LOG_VISIBLE} سجل. صدّر CSV لرؤية الكل.</li>}
          </ul>
        ) : (
          <Empty>لم تسجّل أي بلاغ بعد.</Empty>
        )}
      </section>
      {ask && <Confirm title={ask.title} text={ask.text} action={ask.action} onConfirm={ask.run} onClose={() => setAsk(null)} />}
    </div>
  );
}
