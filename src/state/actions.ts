import { categoryName, reportCategoryFor } from "../analyzer/rules";
import * as api from "../lib/api";
import * as db from "../lib/db";
import * as syncapi from "../lib/syncapi";
import { DEFAULT_FILTERS } from "../lib/filters";
import { errorText, newId } from "../lib/format";
import { kindOf, mergePosts } from "../lib/parse";
import type { AiReview, CaseFile, Cursors, Decision, LogEntry, Post, Profile, ProfileRecord, Timeline, Verdict } from "../lib/types";
import { reanalyze } from "./analysis";
import { get, go, set, type Notice } from "./store";
import { toast } from "./toast";

export type Depth = "quick" | "deep" | "all";
const PAGES: Record<Depth, number> = { quick: 5, deep: 25, all: 200 };
const MEDIA_PAGES: Record<Depth, number> = { quick: 1, deep: 5, all: 200 };
const XAPI_PAGES: Record<Depth, number> = { quick: 1, deep: 4, all: 20 };

const safely = (p: Promise<unknown>) => void p.catch(() => set({ storageFailed: true }));

// ——— القائمة الحالية ———

interface Last {
  key: string;
  /** المنشورات المعروضة عندما لا تكون القائمة أرشيف حساب */
  ids?: string[];
}
const ownerKey = () => get().profile?.handle.toLowerCase() ?? db.LOOSE;

function record(): ProfileRecord | undefined {
  const { profile, cursors, posts } = get();
  return profile ? { key: profile.handle.toLowerCase(), profile, savedAt: Date.now(), cursors, count: posts.length } : undefined;
}

/** يضيف منشورات إلى القائمة ويحفظها فوراً، فلا يضيع شيء إن أُغلقت الصفحة أثناء الاستخراج. */
export function addPosts(incoming: Post[]): number {
  if (!incoming.length) return 0;
  const { list, added, changed } = mergePosts(get().posts, incoming);
  set({ posts: list });
  safely(db.savePosts(ownerKey(), changed, record()));
  if (!get().profile) safely(db.setMeta("last", { key: db.LOOSE, ids: list.map((p) => p.id) } satisfies Last));
  return added;
}

export function clearList() {
  controller?.abort();
  set({ posts: [], profile: null, cursors: {}, selected: new Set(), notice: null, job: null, filters: { ...DEFAULT_FILTERS, keywords: get().filters.keywords } });
  safely(db.setMeta("last", null));
}

export async function openArchive(rec: ProfileRecord | null) {
  controller?.abort();
  const posts = await db.getPosts(rec?.key ?? db.LOOSE);
  set({ posts, profile: rec?.profile ?? null, cursors: rec?.cursors ?? {}, selected: new Set(), notice: null, job: null, filters: DEFAULT_FILTERS });
  safely(db.setMeta("last", { key: rec?.key ?? db.LOOSE } satisfies Last));
}

// ——— المهام الطويلة ———

let controller: AbortController | null = null;
interface Task {
  signal: AbortSignal;
  page: (added: number) => void;
  progress: (done: number, total: number) => void;
}
async function run(label: string, work: (t: Task) => Promise<Notice>) {
  controller?.abort();
  const mine = new AbortController();
  controller = mine;
  const current = () => controller === mine;
  set({ job: { label, added: 0, pages: 0, progress: null }, notice: null });
  const task: Task = {
    signal: mine.signal,
    page: (added) => current() && set((s) => ({ job: s.job && { ...s.job, pages: s.job.pages + 1, added: s.job.added + added } })),
    progress: (done, total) => current() && set((s) => ({ job: s.job && { ...s.job, progress: [done, total] } })),
  };
  let notice: Notice;
  try {
    notice = await work(task);
  } catch (e) {
    if (api.isAbort(e)) notice = { type: "warning", text: "تم الإيقاف. ما استُخرج محفوظ، ويمكنك المتابعة من حيث توقفت." };
    else {
      notice = { type: "error", text: errorText(e), code: e instanceof api.ApiError ? e.code : undefined };
      if (notice.code === "app_session") set({ sessionExpired: true });
    }
  }
  if (!current()) return;
  controller = null;
  set({ job: null, notice });
}
export const stopJob = () => controller?.abort();

/** هل مهام الخادم مفعّلة على هذا النشر؟ انتهاء جلسة الأداة يمر كما هو ليظهر تنبيه الدخول. */
async function serverJobsOk(): Promise<boolean> {
  try {
    return await syncapi.syncAvailable();
  } catch (e) {
    if (e instanceof api.ApiError && e.code === "app_session") throw e;
    return false;
  }
}

/**
 * يصوّت على مهمة خادم حتى انتهائها، مضيفاً منشوراتها أولاً بأول.
 * إيقاف المستخدم يوقف المهمة على الخادم أيضاً؛ أما إغلاق الصفحة فلا يوقفها.
 */
async function pollJob(created: syncapi.JobSnapshot, t: Task, onPosts: (posts: Post[]) => number): Promise<syncapi.ServerJob> {
  const jobId = created.job.id;
  const stopAndThrow = (): never => {
    void syncapi.jobStop(jobId).catch(() => {});
    throw new DOMException("Aborted", "AbortError");
  };
  set((s) => ({ job: s.job && { ...s.job, server: true } }));
  let snap = created;
  let processed = -1;
  let failures = 0;
  for (;;) {
    if (t.signal.aborted) stopAndThrow();
    if (snap.nextSeq !== processed) {
      processed = snap.nextSeq;
      if (snap.posts.length) t.page(onPosts(snap.posts));
    }
    if (snap.job.status !== "running") return snap.job;
    try {
      await api.sleep(900, t.signal);
    } catch {
      stopAndThrow();
    }
    try {
      snap = await syncapi.jobGet(jobId, snap.nextSeq);
      failures = 0;
      syncapi.setJobSeq(jobId, snap.nextSeq);
    } catch (e) {
      if (t.signal.aborted || api.isAbort(e)) stopAndThrow();
      if (++failures >= 6) throw e;
      try {
        await api.sleep(1500, t.signal);
      } catch {
        stopAndThrow();
      }
    }
  }
}

/** يزامن مؤشرات الخطوط الزمنية المحلية مع نتيجة مهمة خادم منتهية. */
function applyServerCursors(final: syncapi.ServerJob) {
  if (!final.timelines) return;
  set((s) => {
    const cursors = { ...s.cursors };
    for (const [name, tl] of Object.entries(final.timelines ?? {})) cursors[name as Timeline] = { cursor: tl.cursor, done: tl.status === "done" };
    return { cursors };
  });
  safely(db.savePosts(ownerKey(), [], record()));
}

// ——— استخراج حساب ———

/**
 * يقرأ خطاً زمنياً من الأحدث. إذا وصل إلى صفحة كلها محفوظة سابقاً قفز إلى المكان الذي توقف عنده آخر مرة،
 * فالتحديث لا يعيد قراءة ما في الأرشيف.
 */
async function crawl(handle: string, timeline: Timeline, pages: number, known: Set<string>, seen: Set<string>, t: Task, resume = false) {
  const save = (c: { cursor: string | null; done: boolean }) => set((s) => ({ cursors: { ...s.cursors, [timeline]: c } }));
  let saved = get().cursors[timeline] ?? null;
  let cursor: string | null = resume ? (saved?.cursor ?? null) : null;
  if (resume) saved = null;
  let repeatStreak = 0;
  for (let i = 0; i < pages; i++) {
    const page = await api.getTimelinePage(handle, timeline, cursor, t.signal);
    if (t.signal.aborted) throw new DOMException("Aborted", "AbortError");
    for (const p of page.posts) seen.add(p.id);
    const next = page.cursor;
    if (saved && page.posts.length && page.posts.every((p) => known.has(p.id))) {
      save(saved);
      t.page(addPosts(page.posts));
      if (saved.done) return;
      cursor = saved.cursor;
      saved = null;
      repeatStreak = 0;
      continue;
    }
    // المؤشر يُسجَّل قبل addPosts، لأنها تحفظ المنشورات وسجل الحساب معاً
    save({ cursor: next, done: !next });
    const added = addPosts(page.posts);
    t.page(added);
    if (!next) {
      save({ cursor: null, done: true });
      safely(db.savePosts(ownerKey(), [], record()));
      return;
    }
    // لا نتوقف لمجرد أن الصفحة كلها مكررة أو فارغة والمؤشر يتقدم؛ التوقف الحقيقي
    // مؤشرٌ لم يتغير مع صفر جديد مرتين متتاليتين (المصدر يعلق على الصفحة الأخيرة)
    repeatStreak = next === cursor && added === 0 ? repeatStreak + 1 : 0;
    if (repeatStreak >= 2) {
      save({ cursor: null, done: true });
      safely(db.savePosts(ownerKey(), [], record()));
      return;
    }
    cursor = next;
  }
}

export function extractAccount(handle: string, depth: Depth, withMedia: boolean, viaXApi = false) {
  return run(`استخراج @${handle}`, async (t) => {
    const key = handle.toLowerCase();
    const old = (await db.getAll<ProfileRecord>("profiles")).find((r) => r.key === key);
    const archived = old ? await db.getPosts(key) : [];
    set({ posts: archived, profile: old?.profile ?? null, cursors: old?.cursors ?? {}, selected: new Set(), filters: { ...DEFAULT_FILTERS, keywords: get().filters.keywords, sort: get().filters.sort, dir: get().filters.dir } });
    let profileError: unknown = null;
    const found = await api.getProfile(handle, t.signal).catch((e) => {
      if (api.isAbort(e) || e.code === "suspended") throw e;
      profileError = e;
      return null;
    });
    if (found?.protected) throw new api.ApiError(`حساب @${found.handle} محمي، ولا يمكن قراءة منشوراته.`, 403);
    // قد يفشل مسار الملف الشخصي وتعمل المنشورات، فنكمل باسم الحساب ونأخذ بقية البيانات من منشوراته
    const profile: Profile = found ?? old?.profile ?? { handle, name: handle, avatar: "", banner: "", bio: "", followers: 0, following: 0, statuses: 0, joined: 0, protected: false, verified: false };
    set({ profile });
    safely(db.setMeta("last", { key }));

    const known = new Set(archived.map((p) => p.id));
    const seen = new Set<string>();
    const errors: string[] = [];
    let timelineOk = false;
    // المسار الرئيسي: مهمة على الخادم تستمر بعد إغلاق الصفحة حتى النهاية.
    // والاحتياطي (بلا مخزن دائم على الخادم) هو الزحف داخل المتصفح كما كان.
    let usedServer = false;
    if (await serverJobsOk()) {
      try {
        const skip = (name: Timeline) => {
          const c = old?.cursors?.[name];
          return c ? { cursor: c.cursor, done: c.done } : null;
        };
        const specs = viaXApi
          ? [{ name: "xapi", pages: XAPI_PAGES[depth], skip: skip("xapi") }]
          : [{ name: "replies", pages: PAGES[depth], skip: skip("replies") }, ...(withMedia ? [{ name: "media", pages: MEDIA_PAGES[depth], skip: skip("media") }] : [])];
        const created = await syncapi.jobCreate("extract", {
          handle: profile.handle,
          viaXApi,
          fallbackToPosts: !viaXApi,
          timelines: specs,
          knownIds: archived.slice(0, 5000).map((p) => p.id),
        });
        usedServer = true;
        const final = await pollJob(created, t, (posts) => {
          for (const p of posts) seen.add(p.id);
          return addPosts(posts);
        });
        if (final.status === "error" && final.error?.code === "x_missing") {
          // كوكي X قديم بمسار ‎/api/x‎ لم يصل الخادم: الزحف الاحتياطي عبر ‎/api/x‎ يعمل به كما كان
          usedServer = false;
          errors.length = 0;
        }
        timelineOk = ["xapi", "replies", "posts"].some((n) => final.timelines?.[n]?.status === "done");
        errors.push(...final.warnings);
        if (final.status === "error" && final.error && !final.warnings.length) errors.push(final.error.message);
        applyServerCursors(final);
      } catch (e) {
        if (api.isAbort(e)) throw e;
        usedServer = false;
        errors.length = 0;
      }
    }
    if (!usedServer) {
      errors.length = 0;
      timelineOk = false;
      const attempt = async (timeline: Timeline, pages: number) => {
        try {
          await crawl(profile.handle, timeline, pages, known, seen, t);
          return true;
        } catch (e) {
          if (api.isAbort(e)) throw e;
          errors.push(errorText(e));
          return false;
        }
      };
      const timelines = async () => {
        if (viaXApi) timelineOk = await attempt("xapi", XAPI_PAGES[depth]);
        else {
          timelineOk = await attempt("replies", PAGES[depth]);
          // بعض الحسابات يفشل خط ردودها ويعمل خط منشوراتها
          if (!timelineOk && !get().cursors.replies && (await attempt("posts", PAGES[depth]))) {
            timelineOk = true;
            errors.length = 0;
          }
        }
      };
      await Promise.all([timelines(), withMedia ? attempt("media", MEDIA_PAGES[depth]) : null]);
    }

    const { posts } = get();
    const added = posts.length - archived.length;
    if (!posts.length) {
      if (!found) {
        set({ profile: null, cursors: {} });
        throw profileError ?? api.notVisible(handle);
      }
      if (errors.length) throw new api.ApiError(errors[0], 500);
      return { type: "warning", text: `لم يُعثر على منشورات عامة للحساب @${profile.handle}.` };
    }
    if (!found && !old) {
      const author = posts.find((p) => p.author.handle.toLowerCase() === key)?.author;
      if (author) set({ profile: { ...profile, ...author } });
      safely(db.savePosts(key, [], record()));
    }
    let gone = 0;
    if (timelineOk && archived.length) gone = await findGone(missingFrom(archived, seen, key), t).catch((e) => (api.isAbort(e) ? Promise.reject(e) : 0));
    const goneText = gone ? ` ${gone} منشور لم يعد متاحاً.` : "";
    const base = archived.length ? `أُضيف ${added} منشور جديد. الأرشيف الآن ${posts.length}.${goneText}` : `استُخرج ${posts.length} منشوراً من @${profile.handle}.`;
    return errors.length ? { type: "warning", text: `${base} تعذّر جزء من الطلب: ${errors[0]}` } : { type: "success", text: base };
  });
}

export function loadOlder(pages: number) {
  const { profile, cursors } = get();
  if (!profile) return;
  return run("جلب منشورات أقدم", async (t) => {
    const before = get().posts.length;
    const known = new Set(get().posts.map((p) => p.id));
    const open = (Object.entries(cursors) as [Timeline, Cursors[Timeline]][]).filter(([, c]) => c && !c.done).map(([k]) => k);
    const results = await Promise.allSettled(open.map((k) => crawl(profile.handle, k, pages, known, new Set(), t, true)));
    const failed = results.find((r) => r.status === "rejected");
    const added = get().posts.length - before;
    if (failed && !added) throw failed.reason;
    return failed ? { type: "warning", text: `أُضيف ${added} منشوراً، ثم توقف المصدر: ${errorText(failed.reason)}` } : { type: "success", text: added ? `أُضيف ${added} منشوراً.` : "لا توجد منشورات إضافية." };
  });
}
export const hasOlder = (c: Cursors) => Object.values(c).some((x) => x && !x.done);

// ——— المنشورات التي لم تعد متاحة ———

/** منشورات محفوظة تقع ضمن الفترة المقروءة الآن ولم تظهر فيها: مرشحة للفحص، لا حكماً بالحذف. */
export function missingFrom(archived: Post[], seen: Set<string>, key: string): string[] {
  const own = archived.filter((p) => p.author.handle.toLowerCase() === key && kindOf(p) !== "repost");
  const read = own.filter((p) => seen.has(p.id));
  if (!read.length) return [];
  const oldest = Math.min(...read.map((p) => p.createdAt));
  return own.filter((p) => !p.goneAt && !seen.has(p.id) && p.createdAt >= oldest).map((p) => p.id).slice(0, 80);
}

async function findGone(ids: string[], t: Task): Promise<number> {
  if (!ids.length) return 0;
  if (!(await api.sourcesHealthy(t.signal))) throw new api.ApiError("مصدرا البيانات غير مستقرين الآن، فلا يمكن الحكم على توفر المنشورات. أعد المحاولة لاحقاً.", 503);
  let done = 0;
  const updates = new Map<string, number | null>();
  await pool(ids, 4, async (id) => {
    const state = await api.checkPresence(id, t.signal);
    if (state !== "unknown") updates.set(id, state === "missing" ? Date.now() : null);
    t.progress(++done, ids.length);
  });
  const changed: Post[] = [];
  const posts = get().posts.map((p) => {
    const at = updates.get(p.id);
    if (at === undefined || !!at === !!p.goneAt) return p;
    const next = { ...p, goneAt: at };
    changed.push(next);
    return next;
  });
  if (changed.length) {
    set({ posts });
    safely(db.savePosts(ownerKey(), changed, record()));
  }
  return changed.filter((p) => p.goneAt).length;
}
export function checkAvailability(posts: Post[]) {
  const ids = posts.map((p) => p.id).slice(0, 200);
  return run("فحص توفر المنشورات", async (t) => {
    const gone = await findGone(ids, t);
    return { type: gone ? "warning" : "success", text: gone ? `${gone} منشور لم يعد متاحاً (محذوف، أو حسابه موقوف أو محمي). نصوصها محفوظة لديك.` : `فُحص ${ids.length} منشور، ولا جديد في توفرها.` };
  });
}

async function pool<T>(items: T[], size: number, work: (item: T) => Promise<void>) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) await work(items[next++]);
    }),
  );
}

// ——— روابط وبحث ———

export function extractLinks(ids: string[]) {
  return run("جلب الروابط", async (t) => {
    let added = 0;
    let done = 0;
    const failed: string[] = [];
    t.progress(0, ids.length);
    await pool(ids, 8, async (id) => {
      const post = await api.getPost(id, t.signal);
      if (post) {
        const n = addPosts([post]);
        added += n;
        t.page(n);
      } else failed.push(id);
      t.progress(++done, ids.length);
    });
    const dup = ids.length - added - failed.length;
    return {
      type: failed.length ? "warning" : "success",
      text: `أُضيف ${added} منشوراً.${dup > 0 ? ` ${dup} موجود مسبقاً.` : ""}${failed.length ? ` تعذّر جلب ${failed.length} (محذوف أو محمي أو المصدر متوقف): ${failed.slice(0, 3).join("، ")}` : ""}`,
    };
  });
}

export function search(query: string, viaXApi: boolean) {
  return run("البحث في X", async (t) => {
    // بحث الخادم: يستمر بعد إغلاق الصفحة حتى آخر صفحة، والنتائج تصل هذا الجهاز أولاً بأول
    if (await serverJobsOk()) {
      const created = await syncapi.jobCreate("search", { query, source: viaXApi ? "xapi" : "free", maxPages: viaXApi ? 20 : 40 });
      let total = 0;
      let cleared = false;
      const final = await pollJob(created, t, (posts) => {
        if (!cleared && posts.length) {
          set({ posts: [], profile: null, cursors: {}, selected: new Set(), filters: DEFAULT_FILTERS });
          cleared = true;
        }
        const n = addPosts(posts);
        total += n;
        return n;
      });
      if (final.status !== "error" || final.error?.code !== "x_missing") {
        if (final.status === "error") throw new api.ApiError(final.error?.message || "تعذّر البحث.", 503, final.error?.code || "search_unavailable");
        if (final.status === "stopped") return { type: "warning", text: `أُوقف البحث. عُثر على ${total} منشوراً حتى الآن.` } as Notice;
        return total ? { type: "success", text: `عُثر على ${total} منشوراً${viaXApi ? " عبر X API (آخر 7 أيام)" : ""}.` } : { type: "warning", text: "لا توجد نتائج لهذا البحث." };
      }
      // x_missing: كوكي X قديم لم يصل الخادم، فيعمل البحث الاحتياطي عبر ‎/api/x‎ كما كان
    }
    let cursor: string | null = null;
    let total = 0;
    let first = true;
    for (let i = 0; i < (viaXApi ? 20 : 40); i++) {
      const page = await api.searchPosts(query, cursor, viaXApi, t.signal);
      if (first && page.posts.length) {
        set({ posts: [], profile: null, cursors: {}, selected: new Set(), filters: DEFAULT_FILTERS });
        first = false;
      }
      const added = addPosts(page.posts);
      total += added;
      t.page(added);
      if (!page.cursor || page.cursor === cursor) break;
      cursor = page.cursor;
    }
    return total ? { type: "success", text: `عُثر على ${total} منشوراً${viaXApi ? " عبر X API (آخر 7 أيام)" : ""}.` } : { type: "warning", text: "لا توجد نتائج لهذا البحث." };
  });
}

export function expandAuthors(handles: string[]) {
  return run("جلب منشورات أصحاب المحدد", async (t) => {
    const before = get().posts.length;
    const failed: string[] = [];
    let done = 0;
    t.progress(0, handles.length);
    await pool(handles, 3, async (h) => {
      try {
        let cursor: string | null = null;
        for (let i = 0; i < 2; i++) {
          const page = await api.getTimelinePage(h, "replies", cursor, t.signal);
          // تبقى هذه المنشورات في القائمة الحالية دون أن تُنسب إلى صاحب الأرشيف
          t.page(addPosts(page.posts.map((p) => ({ ...p, owner: null }))));
          cursor = page.cursor;
          if (!cursor) break;
        }
      } catch (e) {
        if (api.isAbort(e)) throw e;
        failed.push(h);
      }
      t.progress(++done, handles.length);
    });
    return { type: failed.length ? "warning" : "success", text: `أُضيف ${get().posts.length - before} منشوراً من ${handles.length - failed.length} حساب.${failed.length ? ` تعذّر: @${failed.join(" @")}` : ""}` };
  });
}

export function importPosts(posts: Post[]) {
  controller?.abort();
  set({ posts: [], profile: null, cursors: {}, selected: new Set(), filters: DEFAULT_FILTERS, notice: null, job: null });
  addPosts(posts);
}

// ——— التحديد والبلاغ ———

export function toggle(id: string) {
  set((s) => {
    const selected = new Set(s.selected);
    if (!selected.delete(id)) selected.add(id);
    return { selected };
  });
}
export const select = (ids: Iterable<string>) => set((s) => ({ selected: new Set([...s.selected, ...ids]) }));
export const selectOnly = (ids: Iterable<string>) => set({ selected: new Set(ids) });

/** فئة البلاغ المقترحة لمنشور: قرار المستخدم، ثم رأي النموذج اللغوي، ثم أعلى فئة في المحلل. */
export function suggestedCategory(id: string): string | null {
  const { decisions, reviews, analysis } = get();
  const d = decisions.get(id);
  if (d?.verdict === "violation" && d.category) return d.category;
  const r = reviews.get(id);
  if (r?.verdict === "violation" && r.category) return AI_TO_REPORT[r.category] ?? null;
  for (const c of analysis.get(id)?.categories ?? []) {
    const report = reportCategoryFor(c.id);
    if (report) return report;
  }
  return null;
}
const AI_TO_REPORT: Record<string, string> = { abuse: "abuse", hate: "hate", violent: "violent", private: "private", selfharm: "selfharm", cse: "cse", illegal: "illegal", spam: "spam" };

/** يفتح معالج البلاغ على الفئة والحساب الأكثر تكراراً في المنشورات المعطاة. */
export function prepareReport(posts: Post[]) {
  const counts = new Map<string, number>();
  for (const p of posts) {
    const c = suggestedCategory(p.id);
    if (c) counts.set(`${c}:${p.author.handle}`, (counts.get(`${c}:${p.author.handle}`) ?? 0) + 1);
  }
  const best = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0].split(":");
  selectOnly(posts.map((p) => p.id));
  if (best) set((s) => ({ draft: { ...s.draft, categoryId: best[0], variantId: "", handle: best[1] } }));
  go("report");
}

export function addLog(entry: Omit<LogEntry, "id" | "date"> & { id?: string; date?: number }): string {
  const id = entry.id ?? newId();
  set((s) => (s.log.some((e) => e.id === id) ? {} : { log: [{ ...entry, id, date: entry.date ?? Date.now() }, ...s.log] }));
  return id;
}
export const removeLog = (id: string) => set((s) => ({ log: s.log.filter((e) => e.id !== id) }));

// ——— المراجعة ———

export function decide(post: Post, verdict: Verdict, category: string | null) {
  const a = get().analysis.get(post.id);
  const terms = (a?.categories ?? []).flatMap((c) => c.hits.map((h) => `${c.id}:${h.term}`));
  const d: Decision = { id: post.id, verdict, category, terms, text: post.text.slice(0, 280), at: Date.now() };
  set((s) => {
    const selected = new Set(s.selected);
    if (verdict === "violation") selected.add(post.id);
    else selected.delete(post.id);
    return { decisions: new Map(s.decisions).set(post.id, d), selected };
  });
  safely(db.putAll("decisions", [d]));
}
export function undoDecision(id: string) {
  set((s) => {
    const decisions = new Map(s.decisions);
    decisions.delete(id);
    const selected = new Set(s.selected);
    selected.delete(id);
    return { decisions, selected };
  });
  safely(db.remove("decisions", id));
}
export function aiReview(posts: Post[]) {
  const { reviews } = get();
  const todo = posts.filter((p) => p.text.trim() && !reviews.has(p.id)).slice(0, 100);
  if (!todo.length) return toast("كل المنشورات المختارة لها رأي ذكي مسبقاً");
  return run("المراجعة الذكية", async (t) => {
    let done = 0;
    let bad = 0;
    t.progress(0, todo.length);
    const groups: Post[][] = [];
    for (let i = 0; i < todo.length; i += 10) groups.push(todo.slice(i, i + 10));
    await pool(groups, 2, async (group) => {
      const data = await api.server("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ posts: group.map((p) => ({ id: p.id, text: p.text })) }), signal: t.signal });
      const rows: AiReview[] = data.results.map((r: Omit<AiReview, "model" | "at">) => ({ ...r, model: data.model, at: Date.now() }));
      bad += rows.filter((r) => r.verdict === "violation").length;
      set((s) => ({ reviews: new Map([...s.reviews, ...rows.map((r) => [r.id, r] as const)]) }));
      safely(db.putAll("reviews", rows));
      done += group.length;
      t.progress(done, todo.length);
    });
    return { type: "success", text: `راجع النموذج ${done} منشوراً، ورأى أن ${bad} منها مخالف. القرار لك.` };
  });
}

// ——— القضايا ———

export function saveCase(c: CaseFile) {
  const next = { ...c, updatedAt: Date.now() };
  set((s) => ({ cases: [next, ...s.cases.filter((x) => x.id !== c.id)] }));
  safely(db.putAll("cases", [next]));
}
export function createCase(title: string, posts: Post[]): CaseFile {
  const now = Date.now();
  const c: CaseFile = { id: newId(), title, note: "", accounts: [...new Set(posts.map((p) => p.author.handle))], posts, createdAt: now, updatedAt: now };
  saveCase(c);
  return c;
}
export function addToCase(c: CaseFile, posts: Post[]): number {
  const { list, added } = mergePosts(c.posts, posts);
  saveCase({ ...c, posts: list, accounts: [...new Set([...c.accounts, ...posts.map((p) => p.author.handle)])] });
  return added;
}
export function deleteCase(id: string) {
  set((s) => ({ cases: s.cases.filter((c) => c.id !== id) }));
  safely(db.remove("cases", id));
}
export function openCase(c: CaseFile) {
  controller?.abort();
  set({ posts: c.posts, profile: null, cursors: {}, selected: new Set(), filters: DEFAULT_FILTERS, notice: { type: "success", text: `هذه منشورات القضية «${c.title}».` }, job: null });
  safely(db.savePosts(db.LOOSE, c.posts));
  go("posts");
}

// ——— البداية ———

export async function boot() {
  try {
    const [decisions, reviews, cases, last] = await Promise.all([db.getAll<Decision>("decisions"), db.getAll<AiReview>("reviews"), db.getAll<CaseFile>("cases"), db.getMeta<Last | null>("last")]);
    set({ decisions: new Map(decisions.map((d) => [d.id, d])), reviews: new Map(reviews.map((r) => [r.id, r])), cases: cases.sort((a, b) => b.updatedAt - a.updatedAt) });
    if (last && !get().posts.length && !get().job) {
      const rec = last.key ? (await db.getAll<ProfileRecord>("profiles")).find((r) => r.key === last.key) : null;
      const ids = new Set(last.ids);
      const posts = rec ? await db.getPosts(last.key) : !last.key ? (await db.getPosts(db.LOOSE)).filter((p) => !last.ids || ids.has(p.id)) : [];
      if (posts.length && !get().posts.length && !get().job) set({ posts, profile: rec?.profile ?? null, cursors: rec?.cursors ?? {} });
    }
  } catch {
    set({ storageFailed: true });
  }
  await navigator.storage?.persist?.().catch(() => false);
}

export function updateRules(patch: Partial<ReturnType<typeof get>["settings"]>) {
  set((s) => ({ settings: { ...s.settings, ...patch } }));
  reanalyze();
}
export const termLabel = (key: string) => {
  const [category, ...term] = key.split(":");
  return `${term.join(":")} (${categoryName(category)})`;
};
