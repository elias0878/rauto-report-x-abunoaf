import { Copy, Download, LogOut, Plus, Puzzle, RefreshCw, Trash2, Upload } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import EXT from "../generated/extension.json";
import * as db from "../lib/db";
import { copyText, download } from "../lib/exports";
import { errorText, fileStamp, formatDate } from "../lib/format";
import { parseHandle } from "../lib/parse";
import { splitKeywords } from "../lib/text";
import type { LogEntry } from "../lib/types";
import { boot, termLabel, updateRules } from "../state/actions";
import { learnWeights } from "../state/analysis";
import { forgetExtensionAccount } from "../state/extension";
import { pushNow } from "../state/sync";
import { get, set, useStore, type Settings } from "../state/store";
import { toast } from "../state/toast";
import { connectX, disconnectX, openXLogin, saveXApp } from "../state/xaccount";
import { Avatar, Confirm, Handle, Note } from "./ui";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card space-y-3 p-4 sm:p-5">
      <h2 className="font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsTab() {
  return (
    <div className="space-y-4">
      <BrowserSession />
      <SyncSection />
      <ExtensionSection />
      <XApi />
      <Rules />
      <BackupSection />
      <AppSession />
    </div>
  );
}

/** مزامنة إعدادات وتعديلات الحساب على الخادم، بين كل الأجهزة. */
function SyncSection() {
  const sync = useStore((s) => s.sync);
  const [busy, setBusy] = useState(false);
  const manual = async () => {
    setBusy(true);
    const ok = await pushNow();
    setBusy(false);
    toast(ok ? "تمت مزامنة بيانات الحساب مع الخادم" : "تعذّرت المزامنة الآن. بياناتك محفوظة على هذا الجهاز وستُرفع عند التعديل التالي.", ok);
  };
  return (
    <Section title="مزامنة الحساب">
      {sync.available === null && <p className="text-sm text-slate-400">جارٍ التحقق من المزامنة السحابية…</p>}
      {sync.available === true && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-sm text-slate-300">
            المزامنة مفعّلة.
            {sync.updatedAt ? ` آخر تحديث ${formatDate(sync.updatedAt)}.` : " ستُرفع بيانات هذا الجهاز الآن."}
            {sync.pushing && " تُرفع التعديلات…"}
          </p>
          <button type="button" className="btn btn-sm" onClick={manual} disabled={busy || sync.pushing}>
            <RefreshCw size={13} /> مزامنة الآن
          </button>
        </div>
      )}
      {sync.available === false && (
        <Note tone="warning">
          المزامنة السحابية غير مفعّلة بعد على الخادم: اربط مخزن Redis دائم من لوحة Vercel ‏(Storage ← Upstash for Redis) وستعمل المزامنة ومهام الخادم تلقائياً دون أي تغيير هنا.
          حتى ذلك تعمل الأداة كاملة على هذا الجهاز وبياناتك محفوظة فيه.
        </Note>
      )}
      <p className="text-xs leading-6 text-slate-400">
        تُزامَن الإعدادات والقرارات والمراجعات الذكية والقضايا ومسودة البلاغ وسجل البلاغات وفلاتر القائمة داخل حساب الأداة، فتظهر تعديلاتك من أي جهاز تسجّل فيه الدخول. وعمليات الاستخراج والبحث الطويلة تعمل على
        الخادم وتكمل حتى النهاية بعد إغلاق الصفحة، ثم تصل نتائجها إلى أرشيفك.
      </p>
    </Section>
  );
}

/** دخول X العادي في متصفح المستخدم: هو ما تستخدمه نماذج البلاغ وصفحات المنشورات. */
function BrowserSession() {
  const account = useStore((s) => s.xBrowser);
  const extension = useStore((s) => s.extension);
  const [name, setName] = useState("");
  const [ask, setAsk] = useState(false);
  return (
    <Section title="حساب X الذي تبلغ منه">
      {account ? (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3">
          <div className="min-w-0 flex-1">
            <p className="font-bold">
              <bdi dir="ltr">@{account.handle}</bdi>
            </p>
            <p className="text-xs text-slate-400">
              محفوظ منذ {formatDate(account.at)}
              {account.by === "extension" && " · تعرّفت عليه الإضافة"}
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={openXLogin}>
            <RefreshCw size={13} /> فتح نافذة X
          </button>
          <button type="button" className="btn btn-sm btn-danger" onClick={() => setAsk(true)}>
            <Trash2 size={13} /> إزالة
          </button>
        </div>
      ) : (
        <>
          <p className="text-sm leading-7 text-slate-400">سجّل دخولك في نافذة X. يحفظ المتصفح جلستك، فتُفتح نماذج البلاغ والمنشورات بحسابك، ولا تمر كلمة المرور على الأداة.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={openXLogin}>
              تسجيل الدخول إلى X
            </button>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const handle = parseHandle(name);
                if (!handle) return toast("اسم الحساب غير صالح", false);
                set({ xBrowser: { handle, at: Date.now(), by: "manual" } });
                setName("");
              }}
            >
              <input className="field" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} placeholder="@username" aria-label="اسم حسابك في X" />
              <button type="submit" className="btn shrink-0" disabled={!name.trim()}>
                حفظ
              </button>
            </form>
          </div>
          {!extension && <p className="text-xs text-slate-400">بعد تثبيت الإضافة تتعرف الأداة على الحساب المفتوح تلقائياً.</p>}
        </>
      )}
      {ask && (
        <Confirm
          title="إزالة حساب X من الأداة"
          text="ستنسى الأداة اسم الحساب. جلستك في موقع X نفسه تبقى مفتوحة حتى تسجّل الخروج من X."
          action="إزالة الحساب"
          onConfirm={() => {
            set({ xBrowser: null });
            forgetExtensionAccount();
          }}
          onClose={() => setAsk(false)}
        />
      )}
    </Section>
  );
}

/** ربط OAuth للبحث الرسمي واستخراج المنشورات عبر X API. */
function XApi() {
  const x = useStore((s) => s.x);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [ask, setAsk] = useState(false);
  const run = async (work: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
      if (ok) toast(ok);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const [waiting, setWaiting] = useState(false);
  const connect = () => setWaiting(connectX());
  useEffect(() => setWaiting(false), [x]);
  return (
    <Section title="ربط X API (للبحث الرسمي)">
      {x?.account ? (
        <div className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${x.needsReconnect ? "border-amber-500/40 bg-amber-500/5" : "border-emerald-500/30 bg-emerald-500/5"}`} data-testid="x-account">
          <Avatar src={x.account.avatar} name={x.account.name} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">
              <bdi>{x.account.name}</bdi> <Handle name={x.account.handle} />
            </p>
            <p className="text-xs text-slate-400">{x.needsReconnect ? "طلب X إعادة الموافقة. الحساب ما زال محفوظاً." : `مربوط منذ ${formatDate(x.account.since)}، ويبقى حتى تزيله`}</p>
          </div>
          {x.needsReconnect && (
            <button type="button" className="btn btn-sm btn-primary" disabled={busy} onClick={connect}>
              إعادة الربط
            </button>
          )}
          <button type="button" className="btn btn-sm btn-danger" disabled={busy} onClick={() => setAsk(true)}>
            <Trash2 size={13} /> إزالة
          </button>
        </div>
      ) : (
        <p className="text-sm leading-7 text-slate-400">يشغّل البحث بالنص واستخراج المنشورات من X مباشرة. يحتاج تطبيق مطوّر، ويخصم X من رصيده نحو 0.005$ لكل منشور.</p>
      )}
      {x && !x.account && !x.configured && (
        <form
          className="space-y-3 rounded-xl border border-line p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => saveXApp(id.trim(), secret.trim()), "حُفظت بيانات التطبيق");
          }}
        >
          <ol className="list-inside list-decimal space-y-1 text-sm leading-7 text-slate-300">
            <li>
              أنشئ تطبيقاً في{" "}
              <a className="text-sky-300 underline" href="https://console.x.com" target="_blank" rel="noopener noreferrer">
                console.x.com
              </a>{" "}
              وفعّل OAuth 2.0 من نوع Native App بصلاحية Read.
            </li>
            <li>
              ضع رابط الرجوع هذا كما هو:{" "}
              <button type="button" className="btn btn-sm max-w-full" onClick={async () => (await copyText(x.callbackUrl)) && toast("نُسخ رابط الرجوع")}>
                <Copy size={12} className="shrink-0" />{" "}
                <bdi dir="ltr" className="break-all">
                  {x.callbackUrl}
                </bdi>
              </button>
            </li>
            <li>الصق Client ID هنا.</li>
          </ol>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className="field" dir="ltr" value={id} onChange={(e) => setId(e.target.value)} placeholder="Client ID" aria-label="Client ID" autoComplete="off" />
            <input className="field" dir="ltr" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="Client Secret (لنوع Web App فقط)" aria-label="Client Secret" autoComplete="new-password" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy || !id.trim()}>
            حفظ
          </button>
        </form>
      )}
      {x?.configured && !x.account && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={connect}>
            ربط حساب X
          </button>
          {x.source === "user" && (
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => void run(() => saveXApp("", ""))}>
              تغيير Client ID
            </button>
          )}
        </div>
      )}
      {waiting && <Note tone="info">أكمل الموافقة في نافذة X. يظهر حسابك هنا وحده بعد الموافقة.</Note>}
      {error && <Note tone="error">{error}</Note>}
      {ask && <Confirm title="إزالة الحساب المربوط" text="سيُلغى إذن الأداة لدى X ويتوقف البحث الرسمي حتى تربط حساباً من جديد." action="إزالة الحساب" onConfirm={() => void run(disconnectX, "أُزيل الحساب")} onClose={() => setAsk(false)} />}
    </Section>
  );
}

function ExtensionSection() {
  const version = useStore((s) => s.extension);
  const old = version && version !== EXT.version;
  const [firefox, setFirefox] = useState(() => navigator.userAgent.includes("Firefox"));
  const mobile = navigator.userAgent.includes("Android");
  return (
    <Section title="إضافة تعبئة النماذج وإرسالها">
      {version && !old && <Note tone="success">الإضافة متصلة (الإصدار {version}). في تبويب البلاغ اضغط «عبّئ وأرسل».</Note>}
      {old && <Note tone="warning">المثبت هو الإصدار {version}. ثبّت الإصدار {EXT.version} من هنا، ثم أعد تحميل الصفحة.</Note>}
      {!version && <p className="text-sm leading-7 text-slate-400">تعبّئ نماذج البلاغ في help.x.com بما راجعته هنا وترسلها واحداً بعد الآخر، وتسجّل ما أُرسل.</p>}
      {(!version || old) && (
        <>
          <div className="flex gap-2">
            <button type="button" aria-pressed={firefox} className={`chip ${firefox ? "chip-on" : ""}`} onClick={() => setFirefox(true)}>
              Firefox (جوال وكمبيوتر)
            </button>
            <button type="button" aria-pressed={!firefox} className={`chip ${firefox ? "" : "chip-on"}`} onClick={() => setFirefox(false)}>
              Chrome وEdge وBrave
            </button>
          </div>
          <a className="btn btn-primary" href={firefox ? "/extension.xpi" : "/extension.zip"} download={firefox ? (EXT.signed && !mobile ? undefined : `xrd-${EXT.version}.xpi`) : true}>
            <Puzzle size={15} /> تنزيل الإضافة {firefox ? "(XPI)" : "(ZIP)"}
          </a>
          {firefox ? (
            <ol className="list-inside list-decimal text-sm leading-7 text-slate-400">
              {!EXT.signed && (
                <li>
                  وقّع الملف مرة واحدة، لأن Firefox لا يثبّت غير الموقّع: ارفعه في{" "}
                  <a className="text-sky-300 underline" href="https://addons.mozilla.org/developers/addon/submit/distribution" target="_blank" rel="noopener noreferrer">
                    موقع Mozilla
                  </a>{" "}
                  واختر «On your own»، ثم نزّل النسخة الموقّعة.
                </li>
              )}
              <li>
                <b className={mobile ? "text-slate-200" : ""}>على الجوال:</b> الإعدادات، ثم «حول Firefox»، واضغط الشعار 5 مرات. ارجع إلى الإعدادات واختر «تثبيت إضافة من ملف».
              </li>
              <li>
                <b>على الكمبيوتر:</b> افتح <code dir="ltr">about:addons</code>، ثم الترس، ثم «تثبيت إضافة من ملف».
              </li>
              <li>اقبل الأذونات، ثم أعد تحميل هذه الصفحة.</li>
            </ol>
          ) : (
            <ol className="list-inside list-decimal text-sm leading-7 text-slate-400">
              <li>فك ضغط الملف في مجلد ثابت.</li>
              <li>
                افتح <code dir="ltr">chrome://extensions</code> وفعّل «وضع المطوّر».
              </li>
              <li>اضغط «تحميل إضافة غير مضغوطة» واختر المجلد، ثم أعد تحميل هذه الصفحة.</li>
            </ol>
          )}
        </>
      )}
    </Section>
  );
}

function Rules() {
  const settings = useStore((s) => s.settings);
  const decisions = useStore((s) => s.decisions);
  const [custom, setCustom] = useState("");
  const [score, setScore] = useState(60);
  const [ignore, setIgnore] = useState("");
  const learned = useMemo(() => Object.entries(learnWeights(decisions.values())), [decisions]);
  const add = (value: string, apply: (words: string[], s: Settings) => Partial<Settings>, clear: () => void) => {
    const words = splitKeywords(value);
    if (!words.length) return;
    updateRules(apply(words, get().settings));
    clear();
  };
  return (
    <Section title="قواعد المحلل">
      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          add(
            custom,
            (w, s) => ({ custom: [...s.custom.filter((c) => !w.includes(c.term)), ...w.map((term) => ({ term, category: "custom", score }))] }),
            () => setCustom(""),
          );
        }}
      >
        <label className="block">
          <span className="label">كلمات تريد رصدها دائماً (افصل بفاصلة)</span>
          <input className="field" dir="auto" value={custom} onChange={(e) => setCustom(e.target.value)} />
        </label>
        <div className="flex items-center gap-3">
          <label className="flex flex-1 items-center gap-2 text-xs text-slate-400">
            الشدة <input type="range" min={25} max={100} step={5} value={score} onChange={(e) => setScore(Number(e.target.value))} className="flex-1 accent-sky-500" /> <span className="w-7 tabular-nums">{score}</span>
          </label>
          <button type="submit" className="btn btn-sm" disabled={!custom.trim()}>
            <Plus size={13} /> إضافة
          </button>
        </div>
      </form>
      {settings.custom.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {settings.custom.map((c) => (
            <li key={c.term}>
              <button type="button" className="chip" onClick={() => updateRules({ custom: settings.custom.filter((x) => x !== c) })} aria-label={`حذف ${c.term}`}>
                {c.term} · {c.score} <Trash2 size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex items-end gap-2 border-t border-line pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          add(
            ignore,
            (w, s) => ({ ignore: [...new Set([...s.ignore, ...w])] }),
            () => setIgnore(""),
          );
        }}
      >
        <label className="flex-1">
          <span className="label">كلمات يتجاهلها المحلل</span>
          <input className="field" dir="auto" value={ignore} onChange={(e) => setIgnore(e.target.value)} />
        </label>
        <button type="submit" className="btn" disabled={!ignore.trim()}>
          تجاهل
        </button>
      </form>
      {settings.ignore.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {settings.ignore.map((t) => (
            <li key={t}>
              <button type="button" className="chip" onClick={() => updateRules({ ignore: settings.ignore.filter((x) => x !== t) })} aria-label={`إلغاء تجاهل ${t}`}>
                {t} <Trash2 size={11} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="flex items-start gap-2 border-t border-line pt-3 text-sm leading-7">
        <input type="checkbox" className="mt-1.5 size-4 accent-sky-500" checked={settings.learn} onChange={(e) => updateRules({ learn: e.target.checked })} />
        <span>
          تعلّم من قراراتي في المراجعة <span className="block text-xs text-slate-400">الكلمة التي تعدّها سليمة مرتين أو أكثر تنخفض درجتها.</span>
        </span>
      </label>
      {settings.learn && learned.length > 0 && (
        <p className="text-xs leading-6 text-slate-400">
          خُفّضت:{" "}
          {learned
            .slice(0, 15)
            .map(([k, w]) => `${termLabel(k)} إلى ${Math.round(w * 100)}%`)
            .join("، ")}
        </p>
      )}
    </Section>
  );
}

function BackupSection() {
  const file = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { log, settings } = get();
      download(`xrd-backup-${fileStamp()}.json`, JSON.stringify({ ...(await db.exportAll()), log, settings }), "application/json");
    } catch (e) {
      toast(errorText(e), false);
    }
    setBusy(false);
  };
  const restore = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const data = JSON.parse(await f.text());
      if (data?.app !== "x-report-desk" || data.version !== 2) throw new Error("bad file");
      await db.importAll(data);
      const old = get();
      const ids = new Set(old.log.map((e) => e.id));
      const extra = (Array.isArray(data.log) ? data.log : []).filter((e: LogEntry) => e?.id && Array.isArray(e.tweetIds) && Array.isArray(e.links) && !ids.has(e.id));
      set({ log: [...old.log, ...extra].sort((a, b) => b.date - a.date), settings: { ...old.settings, ...data.settings } });
      await boot();
      toast("استُعيدت النسخة ودُمجت مع بياناتك");
    } catch {
      toast("الملف ليس نسخة احتياطية من هذه الأداة", false);
    }
    setBusy(false);
  };
  return (
    <Section title="النسخة الاحتياطية">
      <p className="text-sm leading-7 text-slate-400">أرشيفك وقراراتك وقضاياك محفوظة في هذا المتصفح فقط. نزّل نسخة قبل مسح بيانات المتصفح أو للانتقال إلى جهاز آخر.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
          <Download size={15} /> تنزيل نسخة كاملة
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => file.current?.click()}>
          <Upload size={15} /> استعادة نسخة
        </button>
        <input
          ref={file}
          type="file"
          accept=".json,application/json"
          hidden
          data-testid="restore"
          onChange={(e) => {
            void restore(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
    </Section>
  );
}

function AppSession() {
  const logout = async () => {
    await fetch("/api/session", { method: "DELETE" }).catch(() => null);
    location.assign("/login");
  };
  return (
    <Section title="الخروج من الأداة">
      <p className="text-sm leading-7 text-slate-400">يقفل الأداة على هذا الجهاز. أرشيفك وحسابات X المحفوظة تبقى كما هي.</p>
      <button type="button" className="btn btn-danger" onClick={() => void logout()}>
        <LogOut size={15} /> تسجيل الخروج
      </button>
    </Section>
  );
}
