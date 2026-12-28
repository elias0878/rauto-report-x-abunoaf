import * as db from "../lib/db";
import { ApiError, sleep } from "../lib/api";
import { mergePosts } from "../lib/parse";
import * as syncapi from "../lib/syncapi";
import { mergePayloads, type SyncPayload } from "../lib/syncmerge";
import type { Post, ProfileRecord } from "../lib/types";
import { get, set, setMutateHook } from "./store";

/**
 * مزامنة الحساب: الإعدادات والتعديلات والمسودة والسجل تُرفع إلى خادم الأداة،
 * فتظهر في أي جهاز أو متصفح يُسجَّل فيه الدخول. ومهام الخادم الجارية تُستأنف هنا،
 * ونتائج المكتملة تُستورد إلى الأرشيف المحلي تلقائياً.
 */
let rev = 0;
let applying = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function payload(): SyncPayload {
  const s = get();
  return {
    settings: s.settings,
    draft: s.draft,
    filters: s.filters,
    log: s.log,
    decisions: [...s.decisions.values()],
    reviews: [...s.reviews.values()],
    cases: s.cases,
    xBrowser: s.xBrowser,
  };
}

function applyPayload(p: SyncPayload, serverRev: number, updatedAt: number | null) {
  rev = serverRev;
  applying = true;
  set({
    settings: { ...get().settings, ...p.settings },
    draft: { ...get().draft, ...p.draft, details: { ...get().draft.details, ...p.draft.details } },
    filters: { ...get().filters, ...p.filters },
    log: p.log ?? get().log,
    decisions: new Map((p.decisions ?? []).map((d) => [d.id, d])),
    reviews: new Map((p.reviews ?? []).map((r) => [r.id, r])),
    cases: p.cases ?? get().cases,
    xBrowser: p.xBrowser ?? get().xBrowser,
    sync: { ...get().sync, available: true, rev: serverRev, updatedAt: updatedAt ?? get().sync.updatedAt, pushing: false },
  });
  applying = false;
  void db.putAll("decisions", p.decisions ?? []).catch(() => {});
  void db.putAll("reviews", p.reviews ?? []).catch(() => {});
  void db.putAll("cases", p.cases ?? []).catch(() => {});
}

/** رفع فوري (زر «مزامنة الآن» وحل التعارضات). */
export async function pushNow(): Promise<boolean> {
  if (applying) return false;
  set((s) => ({ sync: { ...s.sync, pushing: true } }));
  try {
    const saved = await syncapi.statePut(rev, payload());
    rev = saved.rev;
    set((s) => ({ sync: { ...s.sync, available: true, rev: saved.rev, updatedAt: saved.updatedAt, pushing: false } }));
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.code === "rev_conflict") {
      try {
        const fresh = await syncapi.stateGet();
        const merged = mergePayloads(fresh.payload, payload());
        applyPayload(merged, fresh.rev, fresh.updatedAt);
        const saved = await syncapi.statePut(fresh.rev, merged);
        rev = saved.rev;
        set((s) => ({ sync: { ...s.sync, available: true, rev: saved.rev, updatedAt: saved.updatedAt, pushing: false } }));
        return true;
      } catch {
        /* نبقى على النسخة المحلية ونعيد المحاولة مع التعديل القادم */
      }
    }
    set((s) => ({ sync: { ...s.sync, pushing: false } }));
    return false;
  }
}

function pushSoon() {
  if (applying || !syncapi.syncUsable()) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void pushNow(), 800);
}

export async function initSync() {
  setMutateHook(pushSoon);
  try {
    const avail = await syncapi.syncAvailable(true);
    if (!avail) {
      set((s) => ({ sync: { ...s.sync, available: false } }));
      return;
    }
    const fresh = await syncapi.stateGet();
    const merged = mergePayloads(fresh.payload, payload());
    applyPayload(merged, fresh.rev, fresh.updatedAt);
    if (!fresh.payload) void pushNow();
  } catch (e) {
    if (e instanceof ApiError && e.code === "app_session") set({ sessionExpired: true });
    else set((s) => ({ sync: { ...s.sync, available: false } }));
  }
}

// ——— مهام الخادم: استئناف واستيراد ———

async function importPosts(job: syncapi.ServerJob, posts: Post[]) {
  const owner = job.kind === "extract" ? String(job.params.handle ?? "").toLowerCase() : db.LOOSE;
  await db.savePosts(owner, posts).catch(() => {});
  if (job.kind === "extract" && owner) {
    const existing = (await db.getAll<ProfileRecord>("profiles").catch(() => [])).find((r) => r.key === owner);
    const author = posts.find((p) => p.author.handle.toLowerCase() === owner)?.author;
    const profile =
      existing?.profile ??
      (author ? { handle: author.handle, name: author.name, avatar: author.avatar, banner: "", bio: "", followers: 0, following: 0, statuses: 0, joined: 0, protected: false, verified: false } : undefined);
    if (profile) {
      const cursors = { ...existing?.cursors };
      for (const [name, tl] of Object.entries(job.timelines ?? {})) cursors[name as keyof typeof cursors] = { cursor: tl.cursor, done: tl.status === "done" };
      const count = await db.countPosts(owner).catch(() => posts.length);
      await db.savePosts(owner, [], { key: owner, profile, savedAt: Date.now(), cursors, count }).catch(() => {});
    }
  }
  set((s) => ({ sync: { ...s.sync, imports: s.sync.imports + 1 } }));
  const cur = get();
  const matches = job.kind === "extract" ? cur.profile?.handle.toLowerCase() === owner : !cur.profile || !cur.posts.length;
  if (matches && posts.length) {
    const { list, changed } = mergePosts(cur.posts, posts);
    if (changed.length) set({ posts: list });
  }
}

/** يستأنف مهمة خادم جارية أو يستورد نتيجتها. آمن للتكرار عبر الأجهزة. */
export async function importJob(jobId: string): Promise<void> {
  let since = syncapi.jobSeq(jobId);
  let wasRunning = false;
  let polls = 0;
  let totalAdded = 0;
  while (polls++ < 60) {
    let snap: syncapi.JobSnapshot;
    try {
      snap = await syncapi.jobGet(jobId, since);
    } catch {
      return;
    }
    since = snap.nextSeq;
    syncapi.setJobSeq(jobId, since);
    if (snap.job.status === "running") wasRunning = true;
    if (snap.posts.length) {
      totalAdded += snap.posts.length;
      await importPosts(snap.job, snap.posts);
    }
    if (snap.job.status !== "running") {
      if (wasRunning && snap.job.status === "done" && totalAdded && !get().job) {
        set({
          notice: {
            type: "success",
            text:
              snap.job.kind === "search"
                ? "اكتمل بحث الخادم وحُفظت نتائجه في قائمتك."
                : "اكتمل الاستخراج على الخادم وحُفظت المنشورات في أرشيف الحساب.",
          },
        });
      }
      return;
    }
    await sleep(1500).catch(() => {});
  }
}

export async function resumeServerJobs() {
  if (!syncapi.syncUsable()) return;
  let jobs: syncapi.ServerJob[];
  try {
    jobs = await syncapi.jobList();
  } catch {
    return;
  }
  for (const job of jobs) {
    if (job.status === "running" || (job.status === "done" && job.postChunks > syncapi.jobSeq(job.id))) void importJob(job.id);
  }
}
