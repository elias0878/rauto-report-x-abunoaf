import { ArrowRight, Check, Clipboard, ExternalLink, SkipForward, Undo2, Zap } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { copyText } from "../lib/exports";
import { fillScript } from "../lib/fillscript";
import { formatDate } from "../lib/format";
import { parseHandle } from "../lib/parse";
import { batches, formUrl, groupByAuthor, hasPlaceholder, REPORT_CATEGORIES, REPORT_POLICY, reportCategory, template } from "../lib/report";
import type { Post } from "../lib/types";
import { addLog, removeLog, suggestedCategory } from "../state/actions";
import { sendBatch } from "../state/extension";
import { go, set, useStore, type ReportDraft } from "../state/store";
import { toast } from "../state/toast";
import { useReported, useSelectedPosts } from "./hooks";
import { Empty, Handle, Note } from "./ui";

const copy = async (text: string, ok: string) => ((await copyText(text)) ? toast(ok) : toast("تعذّر النسخ. انسخ يدوياً من «عرض الروابط».", false));
const patch = (p: Partial<ReportDraft>) => set((s) => ({ draft: { ...s.draft, ...p } }));

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="card p-4 sm:p-5">
      <h2 className="mb-3 flex items-center gap-2 font-bold">
        <span className="flex size-6 items-center justify-center rounded-full bg-sky-500 text-xs text-slate-950">{n}</span> {title}
      </h2>
      {children}
    </section>
  );
}

export function ReportTab() {
  const selected = useSelectedPosts();
  const draft = useStore((s) => s.draft);
  const log = useStore((s) => s.log);
  const profile = useStore((s) => s.profile);
  const extension = useStore((s) => s.extension);
  const reported = useReported();
  const [manual, setManual] = useState("");
  const [via, setVia] = useState<"form" | "inapp">("form");
  const [limit, setLimit] = useState<number | null>(null);
  const [again, setAgain] = useState(false);
  const [agreed, setAgreed] = useState("");
  const [sent, setSent] = useState<Record<string, string>>({});
  const [allPosts, setAllPosts] = useState(false);
  // ما أُبلغ عنه أثناء هذه الجلسة يبقى ظاهراً في دفعته، ولا يُستبعد إلا ما سبقها
  const [before, setBefore] = useState(() => new Set(reported));
  const rebase = () => setBefore(new Set(reported));

  const category = reportCategory(draft.categoryId);
  const groups = useMemo(() => groupByAuthor(selected), [selected]);
  const suggested = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of selected) {
      const c = suggestedCategory(p.id);
      if (c) m.set(c, (m.get(c) ?? 0) + 1);
    }
    return m;
  }, [selected]);
  const handles = groups.map(([h]) => h);
  if (category?.mode === "account" && profile && !handles.some((h) => h.toLowerCase() === profile.handle.toLowerCase())) handles.push(profile.handle);
  const typed = category?.mode === "account" && manual.trim() ? parseHandle(manual) : null;
  const handle = typed || (handles.includes(draft.handle) ? draft.handle : (handles[0] ?? ""));

  const mine = useMemo(() => [...(groups.find(([h]) => h === handle)?.[1] ?? [])].sort((a, b) => a.createdAt - b.createdAt), [groups, handle]);
  // إذا ناسبت منشورات الحساب فئات مختلفة نضع في هذا البلاغ ما يخص فئته فقط
  const matching = category ? mine.filter((p) => (suggestedCategory(p.id) ?? category.id) === category.id) : mine;
  const scoped = allPosts || !matching.length ? mine : matching;
  const eligible = scoped.filter((p) => again || !before.has(p.id));
  const excluded = scoped.length - eligible.length;

  const size = !category ? 0 : category.limitFixed || category.limit === 0 ? category.limit : (limit ?? category.limit);
  const mode = category?.mode === "inapp" ? "inapp" : category?.mode === "account" ? "form" : via;
  const parts: { links: string[]; ids: string[] }[] =
    !category || !handle ? [] : category.mode === "account" ? [{ links: [`https://x.com/${handle}`], ids: [] }] : batches(eligible, size).map((b) => ({ links: b.map((p) => p.url), ids: b.map((p) => p.id) }));

  const key = `${draft.categoryId}:${handle}`;
  const details = draft.details[key] ?? "";
  const setDetails = (text: string) => patch({ details: { ...draft.details, [key]: text } });
  const unfinished = hasPlaceholder(details);
  const token = `${key}:${mode}:${mode === "inapp" ? eligible.map((p) => p.id).join() : parts.flatMap((p) => p.links).join()}`;
  const ready = agreed === token;
  const earlier = log.find((e) => e.categoryId === draft.categoryId && e.handle.toLowerCase() === handle.toLowerCase());
  const variant = category?.variants?.find((v) => v.id === draft.variantId) ?? category?.variants?.[0];
  const url = category ? formUrl(category, variant?.id ?? "") : "";

  const pickCategory = (id: string) => {
    if (id === draft.categoryId) return;
    patch({ categoryId: id, variantId: "" });
    setLimit(null);
    setVia("form");
    setAllPosts(false);
    rebase();
  };
  const pickVia = (v: "form" | "inapp") => {
    setVia(v);
    rebase();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className="btn" onClick={() => go("posts")}>
          <ArrowRight size={15} /> رجوع للمنشورات
        </button>
        <p className="text-sm text-slate-400">
          {selected.length} منشور محدد من {groups.length} حساب
        </p>
      </div>

      <Step n={1} title="ما نوع المخالفة؟">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {REPORT_CATEGORIES.map((c) => (
            <button key={c.id} type="button" aria-pressed={draft.categoryId === c.id} onClick={() => pickCategory(c.id)} className={`rounded-xl border p-3 text-start transition-colors ${draft.categoryId === c.id ? "border-sky-500 bg-sky-500/10" : "border-line bg-ink/60 hover:border-slate-500"}`}>
              <span className="flex items-center gap-2 text-sm font-bold">
                {c.title}
                {suggested.has(c.id) && <span className="tag bg-amber-500/20 text-amber-200">مقترحة لـ {suggested.get(c.id)}</span>}
              </span>
              <span className="block text-xs leading-5 text-slate-400">{c.desc}</span>
              <span className="mt-1 block text-[11px] text-slate-400">{c.mode === "inapp" ? "من داخل X" : c.mode === "account" ? "بلاغ عن الحساب" : c.limit ? `${c.limit} روابط لكل بلاغ` : "كل الروابط في بلاغ واحد"}</span>
            </button>
          ))}
        </div>
      </Step>

      {category && (
        <>
          {category.warning && <Note tone="warning">{category.warning}</Note>}
          <Step n={2} title="من المُبلَّغ عنه؟">
            {handles.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {handles.map((h) => (
                  <button
                    key={h}
                    type="button"
                    aria-pressed={handle === h}
                    className={`chip ${handle === h ? "chip-on" : ""}`}
                    onClick={() => {
                      if (h !== handle) rebase();
                      patch({ handle: h });
                      setManual("");
                      setAllPosts(false);
                    }}
                  >
                    <bdi dir="ltr">@{h}</bdi> <span className="opacity-70">{groups.find(([x]) => x === h)?.[1].length ?? 0}</span>
                  </button>
                ))}
              </div>
            )}
            {category.mode === "account" && (
              <label className="mt-3 block max-w-sm">
                <span className="label">أو أدخل اسم الحساب يدوياً</span>
                <input className="field" dir="ltr" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="@username" aria-invalid={!!manual.trim() && !typed} />
              </label>
            )}
            {category.mode !== "account" && groups.length > 1 && <p className="mt-2 text-xs text-slate-400">نماذج X تقبل حساباً واحداً في كل بلاغ، لذلك تُجهَّز دفعات مستقلة لكل حساب.</p>}
            {category.variants && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
                {category.variants.map((v) => (
                  <button key={v.id} type="button" aria-pressed={variant?.id === v.id} className={`chip ${variant?.id === v.id ? "chip-on" : ""}`} onClick={() => patch({ variantId: v.id })}>
                    {v.label}
                  </button>
                ))}
              </div>
            )}
          </Step>

          {!handle ? (
            <Empty>{category.mode === "account" ? "أدخل اسم الحساب للمتابعة." : "حدد المنشورات المخالفة أولاً من تبويب المنشورات."}</Empty>
          ) : (
            <>
              <Step n={3} title="راجع وجهّز">
                <div className="space-y-3">
                  {category.mode === "posts" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" aria-pressed={via === "form"} className={`chip ${via === "form" ? "chip-on" : ""}`} onClick={() => pickVia("form")}>
                        نموذج مركز المساعدة (عدة روابط)
                      </button>
                      <button type="button" aria-pressed={via === "inapp"} className={`chip ${via === "inapp" ? "chip-on" : ""}`} onClick={() => pickVia("inapp")}>
                        من داخل X (منشوراً منشوراً)
                      </button>
                      {mode === "form" && !category.limitFixed && category.limit > 0 && (
                        <label className="ms-auto flex items-center gap-2 text-xs text-slate-400">
                          روابط لكل بلاغ
                          <input
                            type="number"
                            min={1}
                            max={1000}
                            className="field w-20 py-1"
                            value={size}
                            onChange={(e) => {
                              setLimit(Math.min(1000, Math.max(1, Math.floor(Number(e.target.value)) || 1)));
                              rebase();
                            }}
                          />
                        </label>
                      )}
                    </div>
                  )}
                  {matching.length > 0 && matching.length < mine.length && category.mode !== "account" && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line p-3 text-xs leading-6 text-slate-400">
                      <input type="checkbox" className="mt-1 size-4 accent-sky-500" checked={allPosts} onChange={(e) => setAllPosts(e.target.checked)} />
                      <span>
                        {matching.length} من {mine.length} منشور يناسب فئة «{category.title}»، والباقي تناسبه فئة أخرى. ضمّن الكل في هذا البلاغ.
                      </span>
                    </label>
                  )}
                  {(excluded > 0 || again) && category.mode !== "account" && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-line p-3 text-xs leading-6 text-slate-400">
                      <input type="checkbox" className="mt-1 size-4 accent-sky-500" checked={again} onChange={(e) => setAgain(e.target.checked)} />
                      <span>{excluded > 0 && `استُبعد ${excluded} منشور سبق أن أبلغت عنه. `}تضمين ما سبق الإبلاغ عنه (تكرار البلاغ نفسه قد يقيّد حسابك).</span>
                    </label>
                  )}
                  {category.mode === "account" && earlier && <Note tone="warning">سبق أن أبلغت عن هذا الحساب بهذه الفئة في {formatDate(earlier.date)}.</Note>}
                  {mode === "form" && (
                    <div>
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <label htmlFor="details" className="text-xs text-slate-400">
                          وصف ما يحدث (بكلماتك)
                        </label>
                        <button type="button" className="btn btn-sm ms-auto" onClick={() => setDetails(template(category, "ar", handle))}>
                          قالب عربي
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setDetails(template(category, "en", handle))}>
                          English template
                        </button>
                      </div>
                      <textarea id="details" dir="auto" className="field min-h-28" value={details} onChange={(e) => setDetails(e.target.value)} />
                      {unfinished && <p className="mt-1 text-xs text-amber-300">استبدل النص بين القوسين [ ] بوصفك، وإلا فلن يُنسخ الوصف.</p>}
                    </div>
                  )}
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm leading-6">
                    <input type="checkbox" className="mt-1 size-4 accent-sky-500" checked={ready} onChange={(e) => setAgreed(e.target.checked ? token : "")} />
                    <span>
                      راجعت {category.mode === "account" ? "هذا الحساب" : "هذه المنشورات"}، وأرى بصدق أنها تخالف القاعدة المختارة.{" "}
                      <a className="text-sky-300 underline" href={REPORT_POLICY} target="_blank" rel="noopener noreferrer">
                        سياسة X تعاقب البلاغات الكاذبة أو المكررة
                      </a>
                    </span>
                  </label>
                </div>
              </Step>

              <Step n={4} title={mode === "inapp" ? "الإبلاغ السريع من داخل X" : `أرسل البلاغ (${parts.length} دفعة)`}>
                {mode === "inapp" ? (
                  <InAppReporter key={`${key}:${again}:${allPosts}`} posts={eligible} enabled={ready} onDone={(p) => addLog({ categoryId: category.id, handle, tweetIds: [p.id], links: [p.url], method: "inapp" })} />
                ) : (
                  <div className="space-y-3">
                    {extension ? (
                      <Note tone="success">الإضافة متصلة. افتح النموذج وأجب عن أسئلته الأولى، وستُعبّأ الروابط واسم الحساب والوصف عند ظهور حقولها. الإرسال بيدك.</Note>
                    ) : (
                      <Note tone="info">
                        انسخ الروابط، ثم افتح النموذج، ثم الصقها في مربع المحتوى. لتعبئة تلقائية على الكمبيوتر{" "}
                        <button type="button" className="font-bold text-sky-300 underline" onClick={() => go("settings")}>
                          ثبّت الإضافة
                        </button>
                        ، أو الصق «سكربت التعبئة» في Console داخل صفحة النموذج.
                      </Note>
                    )}
                    {!parts.length && <p className="py-4 text-center text-sm text-slate-400">لا توجد روابط جديدة لهذا الحساب.</p>}
                    {parts.map((b, i) => {
                      const id = `${key}:${b.links.join()}`;
                      const entry = sent[id];
                      const done = !!entry && log.some((e) => e.id === entry);
                      const data = { username: handle, links: b.links, details: unfinished ? "" : details.trim() };
                      return (
                        <div key={id} className={`rounded-xl border p-3 ${done ? "border-emerald-500/40 bg-emerald-500/5" : "border-line"}`} data-batch={i + 1}>
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <h3 className="font-bold">
                              الدفعة {i + 1} <span className="font-normal text-slate-400">· {b.links.length} رابط</span>
                            </h3>
                            {done && (
                              <>
                                <span className="flex items-center gap-1 text-xs text-emerald-300">
                                  <Check size={14} /> أُرسلت
                                </span>
                                <button type="button" className="btn btn-sm ms-auto" onClick={() => removeLog(entry)}>
                                  <Undo2 size={13} /> تراجع
                                </button>
                              </>
                            )}
                          </div>
                          <details className="mt-2 text-xs text-slate-400">
                            <summary>عرض الروابط</summary>
                            <ul dir="ltr" className="mt-1 space-y-0.5 text-left break-all">
                              {b.links.map((l) => (
                                <li key={l}>
                                  <a className="hover:text-sky-300" href={l} target="_blank" rel="noopener noreferrer">
                                    {l}
                                  </a>
                                </li>
                              ))}
                            </ul>
                          </details>
                          {!done && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {extension && (
                                <button
                                  type="button"
                                  className="btn btn-primary"
                                  disabled={!ready}
                                  onClick={() => {
                                    sendBatch({ ...data, title: `${category.title} · @${handle} · الدفعة ${i + 1} من ${parts.length}` });
                                    open(url, "_blank", "noopener");
                                  }}
                                >
                                  <Zap size={15} /> افتح النموذج وعبّئه
                                </button>
                              )}
                              <button type="button" className={`btn ${extension ? "" : "btn-primary"}`} disabled={!ready} onClick={() => copy(b.links.join("\n"), "نُسخت الروابط")}>
                                <Clipboard size={15} /> نسخ الروابط
                              </button>
                              {!extension && (
                                <button type="button" className="btn" disabled={!ready} onClick={() => open(url, "_blank", "noopener")}>
                                  <ExternalLink size={15} /> فتح النموذج
                                </button>
                              )}
                              <button type="button" className="btn" disabled={!ready} onClick={() => copy(`@${handle}`, "نُسخ اسم الحساب")}>
                                اسم الحساب
                              </button>
                              <button type="button" className="btn" disabled={!ready || !details.trim() || unfinished} onClick={() => copy(details.trim(), "نُسخ الوصف")}>
                                الوصف
                              </button>
                              {!extension && (
                                <button type="button" className="btn" disabled={!ready} onClick={() => copy(fillScript(data), "نُسخ سكربت التعبئة")}>
                                  سكربت التعبئة
                                </button>
                              )}
                              <button
                                type="button"
                                className="btn btn-good ms-auto"
                                disabled={!ready}
                                onClick={() => {
                                  const logId = addLog({ categoryId: category.id, handle, tweetIds: b.ids, links: b.links, method: "form" });
                                  setSent((s) => ({ ...s, [id]: logId }));
                                }}
                              >
                                <Check size={15} /> تم الإرسال
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Step>
            </>
          )}
        </>
      )}
      {!category && selected.length === 0 && <Empty>حدد منشورات من تبويب المنشورات، أو اختر فئة «انتحال شخصية» أو «مستخدم قاصر» للإبلاغ عن حساب كامل.</Empty>}
    </div>
  );
}

function InAppReporter({ posts, enabled, onDone }: { posts: Post[]; enabled: boolean; onDone: (p: Post) => string }) {
  const [list] = useState(posts);
  const [at, setAt] = useState(0);
  const [state, setState] = useState<Record<string, string | null>>({});
  const link = useRef<HTMLAnchorElement>(null);
  const post = list[at];
  const count = (done: boolean) => list.filter((p) => p.id in state && !!state[p.id] === done).length;
  const act = (done: boolean) => {
    if (!post || !enabled) return;
    if (!state[post.id]) setState({ ...state, [post.id]: done ? onDone(post) : null });
    setAt(at + 1);
  };
  const back = () => {
    const prev = list[at - 1];
    if (!prev) return;
    const entry = state[prev.id];
    if (entry) removeLog(entry);
    const next = { ...state };
    delete next[prev.id];
    setState(next);
    setAt(at - 1);
  };
  // يُحدَّث المستمع مع كل عرض مباشرة، فلا يصل ضغط سريع إلى المنشور السابق
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !enabled || (e.target as HTMLElement).closest("input:not([type=checkbox]), textarea, select")) return;
      if (e.code === "KeyO") link.current?.click();
      else if (e.code === "KeyD") act(true);
      else if (e.code === "KeyS") act(false);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });
  return (
    <div className="space-y-3">
      <p className="flex justify-between text-sm text-slate-400">
        <span>
          {Math.min(at + 1, list.length)} / {list.length}
        </span>
        <span>
          أُبلغ: {count(true)} · تُخطي: {count(false)}
        </span>
      </p>
      {post ? (
        <div className="rounded-xl border border-line p-4">
          <p className="text-xs text-slate-400">
            <Handle name={post.author.handle} /> · {formatDate(post.createdAt)}
          </p>
          <p dir="auto" className="mt-2 max-h-56 overflow-y-auto leading-8 break-words whitespace-pre-wrap">
            {post.text || "(بدون نص. افتح المنشور لمعاينة الوسائط)"}
          </p>
          <p className="mt-3 text-xs text-slate-400">في صفحة المنشور: اضغط ••• ثم «إبلاغ عن المنشور» واختر السبب المطابق.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <a ref={link} className={`btn btn-primary ${enabled ? "" : "pointer-events-none opacity-45"}`} aria-disabled={!enabled} href={enabled ? post.url : undefined} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={15} /> فتح المنشور <kbd className="max-sm:hidden">O</kbd>
            </a>
            <button type="button" className="btn btn-good" onClick={() => act(true)} disabled={!enabled}>
              <Check size={15} /> تم الإبلاغ <kbd className="max-sm:hidden">D</kbd>
            </button>
            <button type="button" className="btn" onClick={() => act(false)} disabled={!enabled}>
              <SkipForward size={15} /> تخطٍّ <kbd className="max-sm:hidden">S</kbd>
            </button>
            {at > 0 && (
              <button type="button" className="btn ms-auto" onClick={back}>
                <Undo2 size={15} /> السابق
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-line p-6 text-center">
          <p className="font-bold text-emerald-300">{list.length ? "انتهت القائمة" : "لا توجد منشورات في القائمة"}</p>
          {at > 0 && (
            <button type="button" className="btn mt-3" onClick={back}>
              <Undo2 size={15} /> السابق
            </button>
          )}
        </div>
      )}
    </div>
  );
}
