import { ArrowRight, Check, Clipboard, ExternalLink, Send, SkipForward, Undo2 } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { copyText } from "../lib/exports";
import { fillScript } from "../lib/fillscript";
import { formatDate, newId } from "../lib/format";
import { parseHandle } from "../lib/parse";
import { ACCOUNT_TOKEN, batches, clampPerReport, DSA_REASONS, EU_COUNTRIES, fitReportText, formUrl, groupByAuthor, hasPlaceholder, MAX_PER_REPORT, REPORT_CATEGORIES, REPORT_POLICY, REPORT_TEXT_MAX, reportCategory, submitSize, template, type ReportCategory } from "../lib/report";
import type { Post, ReportJob } from "../lib/types";
import { addLog, removeLog, suggestedCategory } from "../state/actions";
import { openRunner, removeJobs, sendJobs, updateJob } from "../state/extension";
import { go, set, useStore, type ReportDraft } from "../state/store";
import { toast } from "../state/toast";
import { useReported, useSelectedPosts } from "./hooks";
import { Empty, Handle, Note } from "./ui";

const copy = async (text: string, ok: string) => ((await copyText(text)) ? toast(ok) : toast("تعذّر النسخ. انسخ يدوياً من «عرض الروابط».", false));
const ALL = "*";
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
  const jobs = useStore((s) => s.jobs);
  const contact = useStore((s) => s.settings.contact);
  const reported = useReported();
  const [manual, setManual] = useState("");
  const [via, setVia] = useState<"form" | "inapp">("form");
  const [sel, setSel] = useState<Record<string, string>>({});
  const setOpt = (id: string, v: string) => setSel((s) => ({ ...s, [id]: v }));
  const [again, setAgain] = useState(false);
  const [agreed, setAgreed] = useState("");
  const [sent, setSent] = useState<Record<string, string>>({});
  const [allPosts, setAllPosts] = useState(false);
  const [kind, setKind] = useState("");
  // توزيع المنشورات تلقائياً على فئاتها المقترحة عند تنوعها، ويمكن إطفاؤه يدوياً
  const [distribute, setDistribute] = useState(true);
  const [selByCat, setSelByCat] = useState<Record<string, Record<string, string>>>({});
  const [kindByCat, setKindByCat] = useState<Record<string, string>>({});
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
  const all = draft.handle === ALL && category?.mode !== "account" && groups.length > 1;
  const handle = typed || (all || handles.includes(draft.handle) ? draft.handle : (handles[0] ?? ""));

  const mine = useMemo(() => [...(all ? selected : (groups.find(([h]) => h === handle)?.[1] ?? []))].sort((a, b) => a.createdAt - b.createdAt), [groups, handle, all, selected]);
  // إذا ناسبت منشورات الحساب فئات مختلفة نضع في هذا البلاغ ما يخص فئته فقط
  const matching = category ? mine.filter((p) => (suggestedCategory(p.id) ?? category.id) === category.id) : mine;
  const scoped = allPosts || !matching.length ? mine : matching;
  const distCats = useMemo(() => {
    const s = new Set<string>();
    for (const p of mine) {
      const c = suggestedCategory(p.id);
      const cat = c ? reportCategory(c) : undefined;
      if (cat?.mode === "posts") s.add(cat.id);
    }
    return s;
  }, [mine]);
  const formPosts = category?.mode === "posts" && via === "form";
  const distActive = distribute && !allPosts && !!formPosts && distCats.size >= 2;
  // عند التوزيع: كل منشور في فئته المقترحة (منشورات بلا اقتراح في الفئة المختارة)،
  // وإلا دلو واحد بالسلوك السابق نفسه تماماً.
  const buckets: { cat: ReportCategory; posts: Post[] }[] = !category
    ? []
    : distActive
      ? [...new Set([...distCats, category.id])].flatMap((id) => {
          const cat = reportCategory(id)!;
          const posts = mine.filter((p) => {
            const c = suggestedCategory(p.id);
            const cc = c ? reportCategory(c) : undefined;
            return cc?.mode === "posts" ? cc.id === id : id === category.id;
          });
          return posts.length ? [{ cat, posts }] : [];
        })
      : [{ cat: category, posts: scoped }];
  const bucketEligible = (posts: Post[]) => posts.filter((p) => again || !before.has(p.id));
  const eligible = bucketEligible(scoped);
  const excluded = distActive
    ? buckets.reduce((n, b) => n + b.posts.length, 0) - buckets.reduce((n, b) => n + bucketEligible(b.posts).length, 0)
    : scoped.length - eligible.length;

  const extNum = extension ? extension.split(".").reduce((n, x, i) => n + (Number(x) || 0) * [10000, 100, 1][i]!, 0) : 0;
  const canAuto = !!jobs && extNum >= 20400;
  const perReport = clampPerReport(draft.perReport ?? 5);
  const setPerReport = (n: number) => patch({ perReport: clampPerReport(n) });
  const size = !category ? 0 : category.mode === "posts" ? submitSize(category, perReport) : category.limit;
  const mode = category?.mode === "inapp" ? "inapp" : category?.mode === "account" ? "form" : via;
  const parts: Part[] =
    !category || !handle
      ? []
      : category.mode === "account"
        ? [{ handle, links: [`https://x.com/${handle}`], ids: [], catId: category.id }]
        : buckets.flatMap((b) =>
            groupByAuthor(bucketEligible(b.posts)).flatMap(([h, posts]) =>
              batches(posts, b.cat.mode === "posts" ? submitSize(b.cat, perReport) : b.cat.limit).map((x) => ({ handle: h, links: x.map((p) => p.url), ids: x.map((p) => p.id), catId: b.cat.id })),
            ),
          );

  const key = `${draft.categoryId}:${handle}`;
  const details = draft.details[key] ?? "";
  const setDetails = (text: string) => patch({ details: { ...draft.details, [key]: text } });
  const unfinished = hasPlaceholder(details);
  const token = `${key}:${mode}:${mode === "inapp" ? eligible.map((p) => p.id).join() : parts.map((p) => `${p.catId}:${p.links.join()}`).join("|")}`;
  const ready = agreed === token;
  const earlier = log.find((e) => e.categoryId === draft.categoryId && e.handle.toLowerCase() === handle.toLowerCase());
  const variant = category?.variants?.find((v) => v.id === draft.variantId) ?? category?.variants?.[0];
  const url = category ? formUrl(category, variant?.id ?? "") : "";

  const partId = (b: Part) => `${b.catId}:${b.handle}:${b.links.join()}`;
  const isDone = (b: Part) => log.some((e) => e.id === sent[partId(b)]);
  const jobOf = (b: Part) => jobs?.find((j) => (b.ids.length ? j.tweetIds.some((id) => b.ids.includes(id)) : j.categoryId === b.catId && j.username === b.handle));
  const datesOf = (list: Post[], lang: "ar" | "en") => {
    const ts = list.map((x) => x.createdAt).sort((a, b) => a - b);
    if (!ts.length) return "";
    const f = (t: number) => new Date(t).toISOString().slice(0, 10);
    return ts.length === 1 ? f(ts[0]!) : `${f(ts[0]!)}${lang === "ar" ? " إلى " : " to "}${f(ts[ts.length - 1]!)}`;
  };
  const selFor = (catId: string) => (catId === category?.id ? sel : (selByCat[catId] ?? {}));
  const kindFor = (catId: string) => (catId === category?.id ? kind : (kindByCat[catId] ?? ""));
  const setOptFor = (catId: string, id: string, v: string) =>
    catId === category?.id ? setOpt(id, v) : setSelByCat((s) => ({ ...s, [catId]: { ...s[catId], [id]: v } }));
  const setKindFor = (catId: string, v: string) => (catId === category?.id ? setKind(v) : setKindByCat((s) => ({ ...s, [catId]: v })));
  const autoForCat = (cat: ReportCategory, lang: "ar" | "en", posts: Post[], handleText: string, count: number | undefined = posts.length) => {
    const s = selFor(cat.id);
    const k = kindFor(cat.id);
    return template(cat, lang, handleText, {
      count,
      when: datesOf(posts, lang),
      kind: k ? (cat.kinds?.find(([v]) => v === k)?.[lang === "ar" ? 1 : 0] ?? k) : "",
      country: lang === "ar" ? (EU_COUNTRIES.find(([v]) => v === s.country)?.[1] ?? s.country) : s.country,
      reason: lang === "ar" ? (DSA_REASONS.find(([v]) => v === s.reason)?.[1] ?? s.reason) : s.reason,
      sub: s.subcategory || "Other",
    });
  };
  const autoFor = (lang: "ar" | "en") => (!category ? "" : autoForCat(category, lang, eligible, all ? ACCOUNT_TOKEN : handle, all ? undefined : eligible.length));
  const textFor = (h: string) => (unfinished ? "" : fitReportText((details.trim() || autoFor("ar")).replaceAll(ACCOUNT_TOKEN, h)));
  const distKey = (catId: string) => `${catId}:*`;
  const distDetails = (catId: string) => draft.details[distKey(catId)] ?? "";
  const textForPart = (b: Part) => {
    if (!distActive) return textFor(b.handle);
    const cat = reportCategory(b.catId) ?? category!;
    const manual = distDetails(b.catId);
    if (hasPlaceholder(manual)) return "";
    const own = bucketEligible(buckets.find((x) => x.cat.id === b.catId)?.posts ?? []).filter((x) => x.author.handle === b.handle);
    return fitReportText((manual.trim() || autoForCat(cat, "ar", own.length ? own : eligible, ACCOUNT_TOKEN)).replaceAll(ACCOUNT_TOKEN, b.handle));
  };
  const waiting = parts.filter((b) => !isDone(b) && !jobOf(b));
  const missingCats = distActive ? buckets.map((b) => b.cat) : category ? [category] : [];
  const missingList: string[] = [];
  if (!ready) missingList.push("تأكيد المراجعة");
  if (distActive ? buckets.some((b) => hasPlaceholder(distDetails(b.cat.id))) : unfinished) missingList.push("إكمال الوصف");
  for (const cat of missingCats) {
    const s = selFor(cat.id);
    if (cat.kinds && !kindFor(cat.id)) missingList.push("نوع المعلومات");
    for (const x of cat.selects ?? []) if (x.required && !s[x.id]) missingList.push(x.label);
    if (cat.signature && !contact.name.trim()) missingList.push("اسمك الكامل");
  }
  const missing = [...new Set(missingList)].join("، ");
  const setContact = (c: Partial<typeof contact>) => set((s) => ({ settings: { ...s.settings, contact: { ...s.settings.contact, ...c } } }));
  const autoSend = (list: Part[]) => {
    if (!category || missing || !list.length) return;
    const now = Date.now();
    const made = list.map((b, i): ReportJob => {
      const cat = reportCategory(b.catId) ?? category;
      const s = selFor(cat.id);
      const k = kindFor(cat.id);
      const options: Record<string, string> = { contentType: "Post" };
      if (k) options.kind = k;
      for (const x of cat.selects ?? []) if (s[x.id]) options[x.id] = s[x.id];
      if (cat.subcategories && s.reason) options.subcategory = s.subcategory || "Other";
      const v = cat.variants?.find((x) => x.id === draft.variantId) ?? cat.variants?.[0];
      return {
        id: newId(),
        n: now * 1000 + i,
        url: formUrl(cat, v?.id ?? ""),
        // علامتا العزل تحفظان ترتيب ‎@‎ داخل النص العربي
        title: `${cat.title} · \u2066@${b.handle}\u2069${b.ids.length ? ` · ${b.ids.length} رابط` : ""}`,
        username: b.handle,
        links: b.links,
        details: textForPart(b),
        email: contact.email.trim(),
        name: contact.name.trim(),
        kind: k,
        options,
        consents: ["accurate", ...(cat.consents ?? []).map((c) => c.id)],
        mode: cat.mode === "account" ? "account" : "posts",
        limit: cat.limit,
        hold: !!cat.hold,
        categoryId: cat.id,
        tweetIds: b.ids,
        state: "wait",
        at: now,
      };
    });
    setSent((s) => ({ ...s, ...Object.fromEntries(list.map((b, i) => [partId(b), made[i]!.id])) }));
    sendJobs(made);
  };

  const pickCategory = (id: string) => {
    if (id === draft.categoryId) return;
    patch({ categoryId: id, variantId: "" });
    setSel({});
    setVia("form");
    setAllPosts(false);
    setKind("");
    rebase();
  };
  const pickVia = (v: "form" | "inapp") => {
    setVia(v);
    rebase();
  };
  const catCard = (c: ReportCategory) => (
    <button key={c.id} type="button" aria-pressed={draft.categoryId === c.id} onClick={() => pickCategory(c.id)} className={`rounded-xl border p-3 text-start transition-colors ${draft.categoryId === c.id ? "border-sky-500 bg-sky-500/10" : "border-line bg-ink/60 hover:border-slate-500"}`}>
      <span className="flex items-center gap-2 text-sm font-bold">
        {c.title}
        {suggested.has(c.id) && <span className="tag bg-amber-500/20 text-amber-200">مقترحة لـ {suggested.get(c.id)}</span>}
      </span>
      <span className="block text-xs leading-5 text-slate-400">{c.desc}</span>
      <span className="mt-1 block text-[11px] text-slate-400">{c.mode === "inapp" ? "من داخل X" : c.mode === "account" ? "بلاغ عن الحساب" : c.limit ? `حد نموذج X المعلن: ${c.limit} روابط للإرسال` : "كل الروابط في بلاغ واحد"}</span>
    </button>
  );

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

      {!!jobs?.length && <Queue jobs={jobs} />}

      <Step n={1} title="ما نوع المخالفة؟">
        <div className="space-y-5">
          <div>
            <h3 className="mb-2 text-sm font-bold text-slate-300">بلاغات السلامة والمحتوى</h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{REPORT_CATEGORIES.filter((c) => !c.eu).map(catCard)}</div>
          </div>
          <div className="rounded-2xl border border-indigo-400/30 bg-indigo-400/5 p-3">
            <h3 className="mb-1 text-sm font-bold text-indigo-200">بلاغات أوروبا (DSA) — قسم منفصل</h3>
            <p className="mb-3 text-xs leading-6 text-slate-400">
              النموذج الأوروبي الرسمي لطلب إزالة المحتوى غير القانوني داخل الاتحاد الأوروبي، بجميع أقسامه وخياراته: نوع المحتوى، ودولة المخالفة (28 دولة)، والسبب القانوني (15 سبباً)، والتصنيف الفرعي الخاص بكل سبب. تُحدَّد الخيارات كلها تلقائياً في النموذج، وتفاصيل البلاغ محدودة بـ 240 حرفاً. الأداة تملأ قسم المنشورات لأن المستخرَج منشورات.
            </p>
            <div className="grid gap-2">{REPORT_CATEGORIES.filter((c) => c.eu).map(catCard)}</div>
          </div>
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
                {groups.length > 1 && category.mode !== "account" && (
                  <button
                    type="button"
                    aria-pressed={all}
                    className={`chip ${all ? "chip-on" : ""}`}
                    onClick={() => {
                      if (!all) rebase();
                      patch({ handle: ALL });
                      setAllPosts(false);
                    }}
                  >
                    كل الحسابات ({groups.length})
                  </button>
                )}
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
                      {mode === "form" && (
                        <label className="ms-auto flex items-center gap-2 text-xs text-slate-400">
                          تغريدات في البلاغ الواحد
                          <input
                            type="number"
                            min={1}
                            max={MAX_PER_REPORT}
                            className="field w-20 py-1"
                            value={perReport}
                            onChange={(e) => {
                              setPerReport(Number(e.target.value));
                              rebase();
                            }}
                          />
                        </label>
                      )}
                    </div>
                  )}
                  {mode === "form" && category.mode === "posts" && category.limit > 0 && perReport > category.limit && (
                    <p className="text-xs leading-6 text-amber-300">
                      اخترت {perReport} تغريدة في بلاغ واحد كما طلبت، وسيملأها البلاغ كاملة في نموذج واحد دون أي تقسيم. تنبيه: نموذج X يُعلن حداً أقصى قدره {category.limit} روابط للإرسال؛ إن طبّق X حده على الخانة أو رفض العدد ستتوقف الإضافة وتبقي البلاغ كاملاً دون إرسال ناقص، وستريك رسالة X.
                    </p>
                  )}
                  {!!formPosts && distCats.size >= 2 && (
                    <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs leading-6 text-slate-300">
                      <input type="checkbox" className="mt-1 size-4 accent-sky-500" checked={distribute} onChange={(e) => setDistribute(e.target.checked)} />
                      <span>
                        توزيع تلقائي على الفئات: كل منشور يُكمل في فئته المحددة — {[...distCats].map((id) => `${reportCategory(id)?.title} (${mine.filter((x) => suggestedCategory(x.id) === id).length})`).join(" · ")}. أطفئ هذا الخيار لتجميع الكل في فئة «{category.title}» المختارة يدوياً.
                      </span>
                    </label>
                  )}
                  {!distActive && matching.length > 0 && matching.length < mine.length && category.mode !== "account" && (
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
                  {distActive &&
                    buckets.map((b) => {
                      const cat = b.cat;
                      const dk = distKey(cat.id);
                      const dv = distDetails(cat.id);
                      const bs = selFor(cat.id);
                      return (
                        <div key={cat.id} className="space-y-2 rounded-xl border border-line p-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-slate-200">
                              {cat.title} · {bucketEligible(b.posts).length} منشور
                            </span>
                            <button type="button" className="btn btn-sm ms-auto" onClick={() => patch({ details: { ...draft.details, [dk]: autoForCat(cat, "ar", b.posts, ACCOUNT_TOKEN) } })}>
                              وصف جاهز (عربي)
                            </button>
                            <button type="button" className="btn btn-sm" onClick={() => patch({ details: { ...draft.details, [dk]: autoForCat(cat, "en", b.posts, ACCOUNT_TOKEN) } })}>
                              Strong English text
                            </button>
                          </div>
                          <textarea dir="auto" className="field min-h-24" value={dv} onChange={(e) => patch({ details: { ...draft.details, [dk]: e.target.value } })} placeholder={autoForCat(cat, "ar", b.posts, ACCOUNT_TOKEN)} />
                          <p className={`text-xs leading-6 ${dv.length > REPORT_TEXT_MAX ? "text-red-300" : "text-slate-400"}`}>
                            {dv.length}/{REPORT_TEXT_MAX} حرف — يُرسل لكل بلاغات هذه الفئة مع استبدال {ACCOUNT_TOKEN} باسم الحساب.
                            {dv.length > REPORT_TEXT_MAX ? " تجاوزتَ الحد الذي يقبله X، فسيُقتطع الزائد عند الإرسال." : ""}
                          </p>
                          {hasPlaceholder(dv) && <p className="text-xs text-amber-300">استبدل النص بين القوسين [ ] بوصفك، وإلا لن يُرسل هذا الوصف.</p>}
                          {cat.selects?.map((x) => (
                            <label key={x.id} className="block max-w-sm">
                              <span className="label">
                                {x.label}
                                {!x.required && " (اختياري)"}
                              </span>
                              <select className="field" value={bs[x.id] ?? ""} onChange={(e) => setOptFor(cat.id, x.id, e.target.value)}>
                                <option value="">{x.required ? "اختر" : "بدون تحديد"}</option>
                                {x.options.map(([v, l]) => (
                                  <option key={v} value={v}>
                                    {l}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ))}
                          {cat.subcategories && bs.reason && (
                            <label className="block max-w-sm">
                              <span className="label">التصنيف الفرعي (يظهر في النموذج بعد اختيار السبب القانوني)</span>
                              <select className="field" value={bs.subcategory ?? ""} onChange={(e) => setOptFor(cat.id, "subcategory", e.target.value)}>
                                <option value="">أخرى (Other)</option>
                                {(cat.subcategories[bs.reason] ?? [])
                                  .filter((x) => x !== "Other")
                                  .map((x) => (
                                    <option key={x} value={x}>
                                      {x}
                                    </option>
                                  ))}
                              </select>
                            </label>
                          )}
                          {cat.kinds && (
                            <label className="block max-w-sm">
                              <span className="label">نوع المعلومات المنشورة (سؤال إلزامي في النموذج)</span>
                              <select className="field" value={kindFor(cat.id)} onChange={(e) => setKindFor(cat.id, e.target.value)}>
                                <option value="">اختر</option>
                                {cat.kinds.map(([value, label]) => (
                                  <option key={value} value={value}>
                                    {label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      );
                    })}
                  {mode === "form" && !distActive && (
                    <div>
                      <div className="mb-1 flex flex-wrap items-center gap-2">
                        <label htmlFor="details" className="text-xs text-slate-400">
                          وصف ما يحدث (بكلماتك)
                        </label>
                        <button type="button" className="btn btn-sm ms-auto" onClick={() => setDetails(autoFor("ar"))}>
                          وصف قوي جاهز (عربي)
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setDetails(autoFor("en"))}>
                          Strong English text
                        </button>
                      </div>
                      <textarea id="details" dir="auto" className="field min-h-28" value={details} onChange={(e) => setDetails(e.target.value)} placeholder={autoFor("ar")} />
                      {!details.trim() && (
                        <p className="mt-1 text-xs leading-6 text-slate-400">
                          اتركه فارغاً ليُرسل الوصف الجاهز التالي كما هو مخصص لفئته وعدد منشوراته وتواريخها، أو اكتب بنفسك:
                          <span className="mt-1 block max-h-44 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-ink/60 p-2">{autoFor("ar")}</span>
                        </p>
                      )}
                      {all && <p className="mt-1 text-xs text-slate-400">الوصف نفسه يُرسل لكل حساب، ويحل اسم الحساب محل {ACCOUNT_TOKEN}.</p>}
                      {unfinished && <p className="mt-1 text-xs text-amber-300">استبدل النص بين القوسين [ ] بوصفك، وإلا فلن يُنسخ الوصف.</p>}
                      {details.length > REPORT_TEXT_MAX && (
                        <p className="mt-1 text-xs leading-6 text-red-300">
                          {details.length}/{REPORT_TEXT_MAX} حرف — X لا يقبل في خانة التفاصيل أكثر من {REPORT_TEXT_MAX} حرفاً غالباً، وسيُقتطع الزائد عند الإرسال.
                        </p>
                      )}
                      {details.length > 0 && details.length <= REPORT_TEXT_MAX && <p className="mt-1 text-xs text-slate-500">{details.length}/{REPORT_TEXT_MAX} حرف</p>}
                    </div>
                  )}
                  {mode === "form" && !distActive &&
                    category.selects?.map((x) => (
                      <label key={x.id} className="block max-w-sm">
                        <span className="label">
                          {x.label}
                          {!x.required && " (اختياري)"}
                        </span>
                        <select className="field" value={sel[x.id] ?? ""} onChange={(e) => setOpt(x.id, e.target.value)}>
                          <option value="">{x.required ? "اختر" : "بدون تحديد"}</option>
                          {x.options.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                  {mode === "form" && !distActive && category.subcategories && sel.reason && (
                    <label className="block max-w-sm">
                      <span className="label">التصنيف الفرعي (يظهر في النموذج بعد اختيار السبب القانوني)</span>
                      <select className="field" value={sel.subcategory ?? ""} onChange={(e) => setOpt("subcategory", e.target.value)}>
                        <option value="">أخرى (Other)</option>
                        {(category.subcategories[sel.reason] ?? [])
                          .filter((x) => x !== "Other")
                          .map((x) => (
                            <option key={x} value={x}>
                              {x}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {mode === "form" && !distActive && category.kinds && (
                    <label className="block max-w-sm">
                      <span className="label">نوع المعلومات المنشورة (سؤال إلزامي في النموذج)</span>
                      <select className="field" value={kind} onChange={(e) => setKind(e.target.value)}>
                        <option value="">اختر</option>
                        {category.kinds.map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-sm leading-6">
                    <input type="checkbox" className="mt-1 size-4 accent-sky-500" checked={ready} onChange={(e) => setAgreed(e.target.checked ? token : "")} />
                    <span>
                      راجعت {category.mode === "account" ? "هذا الحساب" : "هذه المنشورات"}، وأرى بصدق أنها تخالف القاعدة المختارة، وما أكتبه في البلاغ صحيح.{missingCats.flatMap((c) => (c.consents ?? []).map((x) => ` ${x.text}`))}{" "}
                      <a className="text-sky-300 underline" href={REPORT_POLICY} target="_blank" rel="noopener noreferrer">
                        سياسة X تعاقب البلاغات الكاذبة أو المكررة
                      </a>
                    </span>
                  </label>
                </div>
              </Step>

              <Step n={4} title={mode === "inapp" ? "الإبلاغ السريع من داخل X" : `أرسل البلاغات (${parts.length})`}>
                {mode === "inapp" ? (
                  <InAppReporter key={`${key}:${again}:${allPosts}`} posts={eligible} enabled={ready} onDone={(p) => addLog({ categoryId: category.id, handle: p.author.handle, tweetIds: [p.id], links: [p.url], method: "inapp" })} />
                ) : (
                  <div className="space-y-3">
                    {canAuto ? (
                      <div className="space-y-3 rounded-xl border border-sky-500/40 bg-sky-500/5 p-3">
                        <p className="text-sm leading-7">{missingCats.some((c) => c.hold) ? "تفتح الإضافة النموذج وتعبّئه، وترسله أنت لأنه إقرار قانوني." : "تفتح الإضافة تبويباً واحداً، وتعبّئ كل بلاغ وترسله، ثم تنتقل إلى التالي. ما يُرسل يُسجَّل هنا وحده."}</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <label className="block">
                            <span className="label">بريدك (يُستخدم إذا لم يضعه X بنفسه)</span>
                            <input className="field" dir="ltr" type="email" value={contact.email} onChange={(e) => setContact({ email: e.target.value })} placeholder="name@example.com" autoComplete="email" />
                          </label>
                          {(category.signature || missingCats.some((c) => c.signature)) && (
                            <label className="block">
                              <span className="label">اسمك الكامل (توقيع النموذج)</span>
                              <input className="field" dir="auto" value={contact.name} onChange={(e) => setContact({ name: e.target.value })} autoComplete="name" />
                            </label>
                          )}
                        </div>
                        <button type="button" className="btn btn-primary w-full sm:w-auto" disabled={!!missing || !waiting.length} onClick={() => autoSend(waiting)} data-testid="auto-send">
                          <Send size={15} /> {missingCats.some((c) => c.hold) ? "افتح النموذج وعبّئه" : `عبّئ وأرسل ${waiting.length > 1 ? reports(waiting.length) : "البلاغ"} (${waiting.reduce((n, b) => n + b.links.length, 0)} رابطاً${waiting.length > 1 && !distActive ? ` في ${waiting.length} بلاغاً × ${size} روابط` : ""})`}
                        </button>
                        {missing && <p className="text-xs text-amber-300">ينقص: {missing}.</p>}
                        <p className="text-xs leading-6 text-slate-400">
                          سجّل الدخول إلى X بحساب بريده مؤكد حتى لا يطلب رمزاً لكل بلاغ. تسمح{" "}
                          <a className="text-sky-300 underline" href={REPORT_POLICY} target="_blank" rel="noopener noreferrer">
                            سياسة X
                          </a>{" "}
                          بالبلاغ اليدوي بحسن نية، وتشترط موافقتها المسبقة على الإرسال الآلي، فقد يُقيَّد حسابك.
                        </p>
                      </div>
                    ) : (
                      <Note tone={extension ? "warning" : "info"}>
                        {extension ? `الإضافة المثبتة قديمة (${extension}). ` : "للتعبئة والإرسال تلقائياً "}
                        <button type="button" className="font-bold text-sky-300 underline" onClick={() => go("settings")}>
                          {extension ? "حدّثها" : "ثبّت الإضافة"}
                        </button>
                        {extension ? " لتعمل التعبئة والإرسال التلقائي." : " (تعمل في Firefox للجوال وفي متصفحات الكمبيوتر). أو انسخ الروابط والصقها في النموذج بنفسك."}
                      </Note>
                    )}
                    {!parts.length && <p className="py-4 text-center text-sm text-slate-400">لا توجد روابط جديدة لهذا الحساب.</p>}
                    {parts.map((b, i) => {
                      const id = partId(b);
                      const entry = sent[id];
                      const done = isDone(b);
                      const job = done ? undefined : jobOf(b);
                      const text = textForPart(b);
                      const pcat = reportCategory(b.catId) ?? category;
                      const purl = pcat ? formUrl(pcat, (pcat.variants?.find((v) => v.id === draft.variantId) ?? pcat.variants?.[0])?.id ?? "") : url;
                      return (
                        <div key={id} className={`rounded-xl border p-3 ${done ? "border-emerald-500/40 bg-emerald-500/5" : "border-line"}`} data-batch={i + 1}>
                          <div className="flex flex-wrap items-center gap-2 text-sm">
                            <h3 className="font-bold">
                              البلاغ {i + 1}{" "}
                              <span className="font-normal text-slate-400">
                                · {all && <Handle name={b.handle} />} {b.links.length} رابط{distActive && pcat ? ` · ${pcat.title}` : ""}
                              </span>
                            </h3>
                            {job && <span className={`tag ${STATES[job.state][1]}`}>{STATES[job.state][0]}</span>}
                            {done && entry && (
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
                          {!done && !job && (
                            <div className="mt-3 flex flex-wrap gap-2">
                              {canAuto && parts.length > 1 && (
                                <button type="button" className="btn btn-primary" disabled={!!missing} onClick={() => autoSend([b])}>
                                  <Send size={15} /> هذا فقط
                                </button>
                              )}
                              <button type="button" className={`btn ${canAuto ? "" : "btn-primary"}`} disabled={!ready} onClick={() => copy(b.links.join("\n"), "نُسخت الروابط")}>
                                <Clipboard size={15} /> نسخ الروابط
                              </button>
                              {!jobs && (
                                <>
                                  <button type="button" className="btn" disabled={!ready} onClick={() => open(purl, "_blank", "noopener")}>
                                    <ExternalLink size={15} /> فتح النموذج
                                  </button>
                                  <button type="button" className="btn" disabled={!ready} onClick={() => copy(`@${b.handle}`, "نُسخ اسم الحساب")}>
                                    اسم الحساب
                                  </button>
                                  <button type="button" className="btn" disabled={!ready || !text} onClick={() => copy(text, "نُسخ الوصف")}>
                                    الوصف
                                  </button>
                                  <button type="button" className="btn" disabled={!ready} onClick={() => copy(fillScript({ username: b.handle, links: b.links, details: text, kind: kindFor(b.catId), options: Object.fromEntries([["contentType", "Post"], ...(kindFor(b.catId) ? [["kind", kindFor(b.catId)]] : []), ...(pcat?.selects ?? []).filter((x) => selFor(b.catId)[x.id]).map((x) => [x.id, selFor(b.catId)[x.id]!]), ...(pcat?.subcategories && selFor(b.catId).reason ? [["subcategory", selFor(b.catId).subcategory || "Other"]] : [])]) }), "نُسخ سكربت التعبئة")}>
                                    سكربت التعبئة
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                className="btn btn-good ms-auto"
                                disabled={!ready}
                                onClick={() => {
                                  const logId = addLog({ categoryId: b.catId, handle: b.handle, tweetIds: b.ids, links: b.links, method: "form" });
                                  setSent((s) => ({ ...s, [id]: logId }));
                                }}
                              >
                                <Check size={15} /> {canAuto ? "أرسلته يدوياً" : "تم الإرسال"}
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

interface Part {
  handle: string;
  links: string[];
  ids: string[];
  catId: string;
}
const reports = (n: number) => (n === 2 ? "البلاغين" : n <= 10 ? `${n} بلاغات` : `${n} بلاغاً`);
const STATES: Record<ReportJob["state"], [string, string]> = {
  wait: ["في الانتظار", "bg-slate-500/20 text-slate-300"],
  sending: ["يُرسل", "bg-sky-500/20 text-sky-200"],
  ask: ["يحتاجك", "bg-amber-500/20 text-amber-200"],
  sent: ["أُرسل", "bg-emerald-500/20 text-emerald-200"],
  skipped: ["متخطى", "bg-rose-500/20 text-rose-200"],
};

/** طابور الإضافة. يبقى بعد إغلاق الصفحة أو تبويب النموذج، ويُستأنف من هنا. */
function Queue({ jobs }: { jobs: ReportJob[] }) {
  const open = jobs.filter((j) => j.state !== "skipped");
  const cancel = jobs.filter((j) => j.state === "wait" || j.state === "skipped");
  return (
    <section className="card space-y-3 p-4 sm:p-5" data-testid="queue">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-bold">طابور الإرسال ({jobs.length})</h2>
        {open[0] && (
          <button type="button" className="btn btn-sm btn-primary ms-auto" onClick={() => openRunner(open[0]!.url)}>
            <Send size={13} /> تابع الإرسال
          </button>
        )}
        {cancel.length > 0 && (
          <button type="button" className={`btn btn-sm btn-danger ${open.length ? "" : "ms-auto"}`} onClick={() => removeJobs(cancel.map((j) => j.id))}>
            إلغاء ما لم يُرسل ({cancel.length})
          </button>
        )}
      </div>
      <ul className="max-h-80 space-y-2 overflow-y-auto">
        {jobs.map((j) => (
          <li key={j.id} className="rounded-xl border border-line p-3 text-sm" data-job={j.state}>
            <p className="flex flex-wrap items-center gap-2">
              <bdi>{j.title}</bdi> <span className={`tag ${STATES[j.state][1]}`}>{STATES[j.state][0]}</span>
            </p>
            {j.error && <p className="mt-1 text-xs leading-6 text-slate-400">{j.error}</p>}
            {j.state !== "wait" && (
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" className="btn btn-sm" onClick={() => updateJob({ ...j, state: "sent", error: "", at: Date.now() })}>
                  <Check size={13} /> وصل
                </button>
                <button type="button" className="btn btn-sm" onClick={() => updateJob({ ...j, state: "wait", error: "" })}>
                  أعد المحاولة
                </button>
                <button type="button" className="btn btn-sm btn-danger" onClick={() => removeJobs([j.id])}>
                  إزالة
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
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
