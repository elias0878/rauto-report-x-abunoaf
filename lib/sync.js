// مزامنة الحساب ومهام الخادم الطويلة (استخراج حسابات وبحث).
// المهام تعمل على الخادم في دفعات، وبين كل دفعة تستدعي نفسها ذاتياً برمز موقّع،
// فتستمر حتى النهاية بعد إغلاق الصفحة. النتائج تُحفظ في المخزن الدائم مقسمةً قطعاً،
// ويلتقطها أي جهاز عند فتح الأداة (استئناف واستيراد تلقائي).
import { kvAvailable, kvDel, kvGet, kvSet } from "./kv.js";
import { jobToken } from "./session.js";
import { accessToken, readApp, readSession, refreshSession, seal, toResults, TWEET_FIELDS, unseal, XError, xGet } from "./x.js";

export { kvAvailable };

const fxBase = () => (process.env.FX_API_BASE || "https://api.fxtwitter.com").replace(/\/$/, "");
const enc = new TextEncoder();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MAX_JOBS = 40;
const MAX_JOB_AGE = 24 * 3600_000;

class Budget extends Error {}

// ——— حساب الأداة (تسجيل دخول واحد) ———

export async function accountId() {
  const email = (process.env.AUTH_EMAIL || "app").trim().toLowerCase();
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(`xrd-account|${email}`));
  return Array.from(new Uint8Array(digest).subarray(0, 10), (b) => b.toString(16).padStart(2, "0")).join("");
}

const stateKey = (acct) => `xrd:state:${acct}`;
const jobsKey = (acct) => `xrd:jobs:${acct}`;
const jobKey = (id) => `xrd:job:${id}`;
const postsKey = (id, seq) => `xrd:jobposts:${id}:${seq}`;

// ——— حالة المزامنة (إعدادات وتعديلات) ———

export async function getSyncState(acct) {
  const raw = await kvGet(stateKey(acct));
  if (!raw) return { rev: 0, updatedAt: null, payload: null };
  try {
    const v = JSON.parse(raw);
    return { rev: v.rev ?? 0, updatedAt: v.updatedAt ?? null, payload: v.payload ?? null };
  } catch {
    return { rev: 0, updatedAt: null, payload: null };
  }
}

/** حفظ متفائل بالمراجعة: إن اختلف rev المرسل عما هو مخزن فالحفظ مرفوض مع إرجاع الحالي. */
export async function putSyncState(acct, rev, payload) {
  const current = await getSyncState(acct);
  if (rev !== null && rev !== undefined && Number(rev) !== current.rev) return { ok: false, ...current };
  const next = { rev: current.rev + 1, updatedAt: Date.now(), payload };
  await kvSet(stateKey(acct), JSON.stringify(next));
  return { ok: true, rev: next.rev, updatedAt: next.updatedAt };
}

// ——— تحويل منشورات fxtwitter (نفس تحويل العميل) ———

function toPost(raw, owner) {
  if (!raw?.id || !raw.author?.screen_name || raw.type === "tombstone") return null;
  const handle = raw.author.screen_name;
  const media = Array.isArray(raw.media?.all) ? raw.media.all : [];
  return {
    id: String(raw.id),
    url: `https://x.com/${handle}/status/${raw.id}`,
    text: raw.text ?? "",
    createdAt: raw.created_timestamp ? raw.created_timestamp * 1000 : Date.parse(raw.created_at) || 0,
    author: { handle, name: raw.author.name ?? handle, avatar: raw.author.avatar_url ?? "" },
    likes: raw.likes ?? 0,
    reposts: raw.reposts ?? raw.retweets ?? 0,
    replies: raw.replies ?? 0,
    quotes: raw.quotes ?? 0,
    views: typeof raw.views === "number" ? raw.views : null,
    lang: raw.lang ?? "",
    sensitive: !!raw.possibility_sensitive,
    media: media
      .filter((m) => m?.url)
      .map((m) => {
        const moving = m.type === "video" || m.type === "gif";
        return { type: moving ? m.type : "photo", url: m.url, thumb: moving ? (m.thumbnail_url ?? "") : String(m.url).replace("name=orig", "name=small") };
      }),
    replyTo: raw.replying_to?.screen_name ? { handle: raw.replying_to.screen_name, id: String(raw.replying_to.status ?? "") } : null,
    quote: raw.quote?.author?.screen_name ? { url: raw.quote.url ?? "", handle: raw.quote.author.screen_name, text: raw.quote.text ?? "" } : null,
    repostedBy: raw.reposted_by?.screen_name ?? null,
    owner: owner ? owner.toLowerCase() : null,
  };
}
const toPosts = (list, owner) =>
  (Array.isArray(list) ? list : []).map((r) => toPost(r, owner)).filter(Boolean);

// نفس رسائل العميل حتى تظهر للمستخدم كما كانت
const notVisible = (handle) => `مصدر البيانات لا يرى الحساب @${handle} الآن. تأكد من الاسم، أو أعد المحاولة بعد دقيقة إن كان الحساب موجوداً.`;
function sourceError(status) {
  if (status === 429) return "تم تجاوز حد الطلبات مؤقتاً. انتظر دقيقة ثم أعد المحاولة.";
  if (status >= 500) return `مصدر البيانات (fxtwitter) متوقف مؤقتاً عن هذا الطلب (${status}). أعد المحاولة بعد قليل.`;
  return `مصدر البيانات أعاد خطأ (${status}). أعد المحاولة بعد قليل.`;
}

// ——— جلب مع إعادة محاولات واعٍ بالمهلة ———

async function fxJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { accept: "application/json" } });
  return { status: res.status, data: await res.json().catch(() => null) };
}

/**
 * ينفذ محاولة جلب مع تراجع أسّي. onAttempt يُبلَّغ قبل كل محاولة لحفظ العدد عبر الدفعات،
 * وإن اقتربت المهلة أُوقف ليكمل الخادم من الصفحة نفسها في الدفعة التالية.
 */
async function withRetries(fn, { deadline, maxAttempts, retry404 = false, startAttempt = 0, onAttempt = () => {} }) {
  let last = null;
  for (let a = startAttempt; a < maxAttempts; a++) {
    if (Date.now() > deadline) throw new Budget();
    onAttempt(a + 1);
    try {
      const r = await fn();
      const retryable = r.status === 429 || r.status >= 500 || (r.status === 404 && retry404);
      if (!retryable || a === maxAttempts - 1) return r;
      last = r;
    } catch (e) {
      if (e instanceof Budget) throw e;
      // أخطاء دائمة (401/403 من X) لا تتكرر
      if (e instanceof XError && e.status >= 400 && e.status < 500 && e.status !== 429) throw e;
      last = e;
      if (a === maxAttempts - 1) throw e;
    }
    const backoff = Math.min(4000, 500 * 2 ** a) + Math.round(Math.random() * 250);
    if (Date.now() + backoff > deadline) throw new Budget();
    await sleep(backoff);
  }
  if (last instanceof Error) throw last;
  return last;
}

// ——— سياق X API داخل المهمة (سرّي مختوم في سجل المهمة) ———

async function loadXCtx(job) {
  if (job._xctx) return job._xctx;
  let session = null;
  let app = null;
  if (job.sealedX) {
    const opened = await unseal(job.sealedX);
    session = opened?.session ?? null;
    app = opened?.app ?? null;
  }
  const ctx = { session, app, token: null };
  job._xctx = ctx;
  return ctx;
}

async function xToken(job) {
  const ctx = await loadXCtx(job);
  if (ctx.token && ctx.expiresAt > Date.now() + 120_000) return ctx.token;
  if (ctx.session?.access && !ctx.session.needsReconnect && ctx.session.expiresAt > Date.now() + 120_000) {
    ctx.token = ctx.session.access;
    ctx.expiresAt = ctx.session.expiresAt;
    return ctx.token;
  }
  if (ctx.session?.refresh && ctx.app?.id) {
    const refreshed = await refreshSession(ctx.app, ctx.session);
    ctx.session = refreshed;
    ctx.token = refreshed.access;
    ctx.expiresAt = refreshed.expiresAt;
    job.sealedX = await seal({ session: ctx.session, app: ctx.app });
    return ctx.token;
  }
  if (process.env.X_BEARER_TOKEN) return process.env.X_BEARER_TOKEN;
  throw new XError("اربط حساب X من الإعدادات أولاً.", 401, "x_missing");
}

/** يلتقط سياق X من طلب الإنشاء (كوكي الجلسة أو الرمز العام) ويختمه داخل سجل المهمة. */
async function captureX(request) {
  const session = await readSession(request).catch(() => null);
  const app = await readApp(request).catch(() => null);
  if (!session?.access && !process.env.X_BEARER_TOKEN) return null;
  return seal({ session: session ?? null, app });
}

// ——— جلب صفحات X API ———

async function xapiTimelinePage(job, handle, tl) {
  const token = await xToken(job);
  let [id, next] = (tl.cursor ?? "").split("|");
  if (!id) {
    id = (await xGet(`/2/users/by/username/${handle}`, {}, token)).data?.id;
    if (!/^\d+$/.test(id ?? "")) throw new XError(`الحساب @${handle} غير موجود.`, 404, "x_not_found");
    tl.userId = id;
  }
  const data = await xGet(`/2/users/${id}/tweets`, { max_results: "50", ...TWEET_FIELDS, ...(next ? { pagination_token: next } : {}) }, token);
  return { posts: toResults(data), cursor: data.meta?.next_token ? `${id}|${data.meta.next_token}` : null };
}

function cleanSearchQuery(raw) {
  const day = (name) => raw.match(new RegExp(`(?:^|\\s)${name}:(\\d{4}-\\d{2}-\\d{2})(?=\\s|$)`, "i"))?.[1];
  const [since, until] = [day("since"), day("until")];
  const query = raw.replace(/(?:^|\s)(?:since|until):\d{4}-\d{2}-\d{2}(?=\s|$)/gi, " ").trim();
  const oldest = Date.now() - 7 * 864e5 + 60_000;
  const start = since ? Math.max(Date.parse(`${since}T00:00:00Z`), oldest) : null;
  const end = until ? Math.min(Date.parse(`${until}T00:00:00Z`), Date.now() - 30_000) : null;
  return { query, start, end };
}

async function xapiSearchPage(job, query, cursor) {
  const { query: q, start, end } = cleanSearchQuery(query);
  const token = await xToken(job);
  const data = await xGet(
    "/2/tweets/search/recent",
    { query: q, max_results: "100", ...TWEET_FIELDS, ...(start ? { start_time: new Date(start).toISOString() } : {}), ...(end ? { end_time: new Date(end).toISOString() } : {}), ...(cursor ? { next_token: cursor } : {}) },
    token,
  );
  return { posts: toResults(data), cursor: data.meta?.next_token ?? null };
}

// ——— صفحات fxtwitter ———

async function fxTimelinePage(handle, name, cursor) {
  const q = new URLSearchParams({ count: "100" });
  if (name === "replies") q.set("with_replies", "true");
  if (cursor) q.set("cursor", cursor);
  const { status, data } = await fxJson(`${fxBase()}/2/profile/${encodeURIComponent(handle)}/${name === "media" ? "media" : "statuses"}?${q}`);
  if (status === 204 || (status === 404 && name === "media" && !cursor)) return { status: 200, posts: [], cursor: null, empty: true };
  if (status === 404) return { status, posts: [], cursor: null, notVisible: true };
  if (status !== 200 || !Array.isArray(data?.results)) return { status, posts: [], cursor: null };
  return { status, posts: toPosts(data.results, handle), cursor: data.cursor?.bottom ?? null };
}

async function fxSearchPage(query, cursor) {
  const q = new URLSearchParams({ q: query, feed: "latest", count: "50" });
  if (cursor) q.set("cursor", cursor);
  const { status, data } = await fxJson(`${fxBase()}/2/search?${q}`);
  if (status === 200 && Array.isArray(data?.results)) return { status, posts: toPosts(data.results, null), cursor: data.cursor?.bottom ?? null };
  if (status === 404) return { status: 200, posts: [], cursor: null };
  return { status, posts: [], cursor: null };
}

// ——— سجل المهمة ———

async function readJob(id) {
  const raw = await kvGet(jobKey(id));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function writeJob(job) {
  const { _xctx, ...record } = job;
  job.updatedAt = Date.now();
  await kvSet(jobKey(job.id), JSON.stringify(record));
}

async function flushBuffer(job, buffer, force = false) {
  while (buffer.length >= 100 || (force && buffer.length)) {
    const slice = buffer.splice(0, 100);
    await kvSet(postsKey(job.id, job.postChunks), JSON.stringify(slice));
    job.postChunks++;
  }
}

/** يحفظ السجل مع احترام إيقاف خارجي حدث أثناء الدفعة. */
async function persist(job, buffer) {
  await flushBuffer(job, buffer, true);
  const current = await readJob(job.id).catch(() => null);
  if (current?.status === "stopped") job.status = "stopped";
  await writeJob(job);
  return job.status !== "stopped";
}

export function summarize(job) {
  if (!job) return job;
  const { sealedX, _xctx, ...rest } = job;
  return { ...rest, params: { ...job.params, knownIds: undefined }, postsStored: job.postChunks ?? 0 };
}

export async function getJob(id) {
  return readJob(id);
}

export async function listJobs(acct) {
  const raw = await kvGet(jobsKey(acct));
  const ids = raw ? JSON.parse(raw) : [];
  const jobs = [];
  for (const id of ids) {
    const job = await readJob(id);
    if (job) jobs.push(summarize(job));
  }
  return jobs;
}

export async function stopJob(id) {
  const job = await readJob(id);
  if (!job) return null;
  if (job.status === "running" || job.status === "pending") {
    job.status = "stopped";
    delete job._xctx;
    await writeJob(job);
  }
  return job;
}

export async function readPosts(id, since = 0, maxChunks = 6) {
  const posts = [];
  let seq = Number(since) || 0;
  for (let i = 0; i < maxChunks; i++) {
    const raw = await kvGet(postsKey(id, seq));
    if (!raw) break;
    try {
      posts.push(...JSON.parse(raw));
    } catch {
      break;
    }
    seq++;
  }
  return { posts, nextSeq: seq };
}

async function pruneJobs(acct, keepId) {
  try {
    const raw = await kvGet(jobsKey(acct));
    const ids = raw ? JSON.parse(raw) : [];
    const dropped = ids.filter((x) => x !== keepId).slice(MAX_JOBS - 1);
    for (const id of dropped) {
      const job = await readJob(id).catch(() => null);
      await kvDel(jobKey(id));
      for (let s = 0; s < (job?.postChunks ?? 0); s++) await kvDel(postsKey(id, s));
    }
  } catch {
    /* التنظيف جانبي ولا يعطّل الإنشاء */
  }
}

export async function createJob(request, body) {
  const { kind, params } = body ?? {};
  const acct = await accountId();
  const id = crypto.randomUUID();
  const job = {
    id,
    acct,
    kind,
    params: params ?? {},
    status: "running",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    finishedAt: null,
    fetched: 0,
    pagesDone: 0,
    postChunks: 0,
    error: null,
    warnings: [],
    token: await jobToken(id),
  };
  if (kind === "extract") {
    job.timelines = {};
    job.timelineOrder = [];
    for (const spec of params.timelines ?? []) {
      job.timelineOrder.push(spec.name);
      job.timelines[spec.name] = {
        status: "pending",
        cursor: spec.startCursor ?? null,
        pagesDone: 0,
        fetched: 0,
        attempts: 0,
        jumped: false,
        streak: 0,
        lastUsedCursor: "__none__",
        error: null,
      };
    }
  } else if (kind === "search") {
    job.cursor = null;
    job.streak = 0;
    job.attempts = 0;
  } else {
    throw new Error("نوع مهمة غير معروف.");
  }
  if (params.viaXApi || params.source === "xapi") {
    job.sealedX = await captureX(request);
    if (!job.sealedX && !process.env.X_BEARER_TOKEN) {
      job.status = "error";
      job.error = { message: "اربط حساب X من الإعدادات أولاً لاستخدام X API.", code: "x_missing" };
      job.finishedAt = Date.now();
    }
  }
  await writeJob(job);
  const raw = await kvGet(jobsKey(acct));
  const ids = [id, ...((raw ? JSON.parse(raw) : []).filter((x) => x !== id))].slice(0, MAX_JOBS + 5);
  await kvSet(jobsKey(acct), JSON.stringify(ids));
  void pruneJobs(acct, id);
  return job;
}

// ——— تقدم المهمة ———

function finishExtract(job) {
  const tls = Object.values(job.timelines ?? {});
  const errors = tls.filter((t) => t.status === "error");
  job.warnings = errors.map((t) => t.error?.message).filter(Boolean);
  const anyDone = tls.some((t) => t.status === "done");
  const allSettled = tls.every((t) => t.status === "done" || t.status === "error");
  if (!allSettled) return;
  job.fetched = tls.reduce((n, t) => n + (t.fetched ?? 0), 0);
  if (!anyDone && errors.length) {
    job.status = "error";
    job.error = errors[0].error ?? { message: "تعذّر الاستخراج من المصدر." };
  } else {
    job.status = "done";
  }
  job.finishedAt = Date.now();
}

async function advanceExtract(job, deadline, buffer) {
  const specs = Object.fromEntries((job.params.timelines ?? []).map((s) => [s.name, s]));
  const known = new Set(job.params.knownIds ?? []);
  const handle = job.params.handle;
  for (let oi = 0; oi < job.timelineOrder.length; oi++) {
    const name = job.timelineOrder[oi];
    const spec = specs[name] ?? { name, pages: 5 };
    const tl = job.timelines[name];
    if (!tl || tl.status === "done" || tl.status === "error") continue;
    tl.status = "running";
    while (tl.pagesDone < spec.pages) {
      if (Date.now() > deadline) {
        await persist(job, buffer);
        return false;
      }
      const usedCursor = tl.cursor;
      let page;
      try {
        page = await withRetries(
          async () => {
            if (name === "xapi") {
              const p = await xapiTimelinePage(job, handle, tl);
              return { status: 200, ...p };
            }
            return fxTimelinePage(handle, name, tl.cursor);
          },
          {
            deadline,
            maxAttempts: tl.pagesDone === 0 && tl.fetched === 0 ? 4 : 6,
            retry404: name !== "xapi",
            startAttempt: tl.attempts,
            onAttempt: (n) => (tl.attempts = n),
          },
        );
      } catch (e) {
        if (e instanceof Budget) {
          await persist(job, buffer);
          return false;
        }
        tl.status = "error";
        tl.error = { message: e instanceof XError ? e.message : sourceError(503), code: e instanceof XError ? e.code : "source" };
        break;
      }
      tl.attempts = 0;
      if (page.notVisible || page.status === 404) {
        tl.status = "error";
        tl.error = { message: notVisible(handle), code: "not_visible" };
        break;
      }
      if (page.status !== 200) {
        tl.status = "error";
        tl.error = { message: sourceError(page.status), code: "source" };
        break;
      }
      const posts = page.posts ?? [];
      tl.fetched += posts.length;
      job.fetched = Object.values(job.timelines).reduce((n, t) => n + (t.fetched ?? 0), 0);
      buffer.push(...posts);
      tl.pagesDone++;
      job.pagesDone++;

      // عبور منطقة محفوظة سابقاً: القفز إلى مؤشر الحفظ بدل إعادة قراءتها
      const allKnown = known.size > 0 && posts.length > 0 && posts.every((p) => known.has(p.id));
      if (allKnown && !tl.jumped && spec.skip) {
        tl.jumped = true;
        if (spec.skip.done) {
          tl.status = "done";
          tl.cursor = null;
          break;
        }
        tl.cursor = spec.skip.cursor;
        tl.lastUsedCursor = "__none__";
        tl.streak = 0;
        await persist(job, buffer);
        continue;
      }

      const next = page.cursor ?? null;
      if (!next) {
        tl.status = "done";
        tl.cursor = null;
        break;
      }
      // مؤشر مكرر بلا منشورات جديدة مرتين متتاليتين: نهاية حقيقية لا تعليق
      const repeated = next === usedCursor;
      tl.streak = repeated && posts.length === 0 ? tl.streak + 1 : repeated ? tl.streak + 1 : 0;
      if (repeated && tl.streak >= 2) {
        tl.status = "done";
        tl.cursor = null;
        break;
      }
      tl.lastUsedCursor = usedCursor;
      tl.cursor = next;
      await persist(job, buffer);
      if (job.status === "stopped") return false;
    }
    if (tl.status === "pending" || tl.status === "running") tl.status = tl.pagesDone >= spec.pages ? "done" : tl.status;
    // خط بديل: إن فشل خط الردود من أول صفحة ولم يُجلب شيء، جرّب خط المنشورات كما كان العميل يفعل
    if (
      name === "replies" &&
      tl.status === "error" &&
      tl.fetched === 0 &&
      job.params.fallbackToPosts &&
      !job.timelines.posts &&
      !job.timelineOrder.includes("posts")
    ) {
      job.timelineOrder.push("posts");
      job.timelines.posts = { status: "pending", cursor: null, pagesDone: 0, fetched: 0, attempts: 0, jumped: false, streak: 0, lastUsedCursor: "__none__", error: null };
      specs.posts = { name: "posts", pages: spec.pages, skip: null };
      job.params.timelines = [...(job.params.timelines ?? []), specs.posts];
    }
  }
  finishExtract(job);
  await persist(job, buffer);
  return job.status !== "running";
}

async function advanceSearch(job, deadline, buffer) {
  const maxPages = job.params.maxPages ?? 40;
  while (job.pagesDone < maxPages) {
    if (Date.now() > deadline) {
      await persist(job, buffer);
      return false;
    }
    const usedCursor = job.cursor;
    let page;
    try {
      page = await withRetries(
        async () => {
          if (job.params.source === "xapi") {
            const p = await xapiSearchPage(job, job.params.query, job.cursor);
            return { status: 200, ...p };
          }
          return fxSearchPage(job.params.query, job.cursor);
        },
        { deadline, maxAttempts: 4, retry404: false, startAttempt: job.attempts, onAttempt: (n) => (job.attempts = n) },
      );
    } catch (e) {
      if (e instanceof Budget) {
        await persist(job, buffer);
        return false;
      }
      job.status = "error";
      job.error =
        job.params.source === "free"
          ? { message: "البحث المجاني متوقف حالياً من المصدر (fxtwitter).", code: "search_unavailable" }
          : { message: e instanceof XError ? e.message : "تعذّر البحث عبر X API.", code: e instanceof XError ? e.code : "x_error" };
      job.finishedAt = Date.now();
      await persist(job, buffer);
      return true;
    }
    job.attempts = 0;
    if (page.status !== 200) {
      job.status = "error";
      job.error =
        job.params.source === "free"
          ? { message: "البحث المجاني متوقف حالياً من المصدر (fxtwitter).", code: "search_unavailable" }
          : { message: sourceError(page.status), code: "source" };
      job.finishedAt = Date.now();
      await persist(job, buffer);
      return true;
    }
    const posts = page.posts ?? [];
    job.fetched += posts.length;
    job.pagesDone++;
    buffer.push(...posts);
    const next = page.cursor ?? null;
    if (!next) {
      job.status = "done";
      job.finishedAt = Date.now();
      await persist(job, buffer);
      return true;
    }
    const repeated = next === usedCursor;
    job.streak = repeated && posts.length === 0 ? job.streak + 1 : repeated ? job.streak + 1 : 0;
    if (repeated && job.streak >= 2) {
      job.status = "done";
      job.finishedAt = Date.now();
      await persist(job, buffer);
      return true;
    }
    job.cursor = next;
    await persist(job, buffer);
    if (job.status === "stopped") return false;
  }
  job.status = "done";
  job.finishedAt = Date.now();
  await persist(job, buffer);
  return true;
}

/** ينفّذ دفعة واحدة ضمن الميزانية الزمنية. يعيد true إن انتهت المهمة. */
export async function advanceJob(job, budgetMs = 20_000) {
  if (!job || job.status !== "running") return true;
  if (Date.now() - job.createdAt > MAX_JOB_AGE) {
    job.status = "error";
    job.error = { message: "تجاوزت المهمة حدها الزمني على الخادم. أعد تشغيلها من الأداة.", code: "timeout" };
    job.finishedAt = Date.now();
    await writeJob(job);
    return true;
  }
  const buffer = [];
  const deadline = Date.now() + budgetMs;
  try {
    return job.kind === "search" ? await advanceSearch(job, deadline, buffer) : await advanceExtract(job, deadline, buffer);
  } catch (e) {
    // أي خطأ غير متوقع لا يجب أن يقتل السلسلة بصمت
    try {
      await flushBuffer(job, buffer, true);
    } catch {}
    if (job.status === "running") {
      job.status = "error";
      job.error = { message: e instanceof XError ? e.message : "حدث خطأ في الخادم أثناء المهمة. أعد المحاولة.", code: "server" };
      job.finishedAt = Date.now();
    }
    await writeJob(job).catch(() => {});
    return true;
  }
}

let waitUntilFn = null;
async function schedule(request, promise) {
  try {
    waitUntilFn ??= (await import("@vercel/functions").catch(() => null))?.waitUntil ?? (() => {});
    waitUntilFn(promise);
  } catch {
    /* خارج Vercel يكفي الإطلاق دون انتظار */
  }
  void promise.catch(() => {});
  void request;
}

/**
 * يجدول استدعاءً ذاتياً يكمل المهمة. الرمز موقّع بمفتاح الخادم ولا يصل المتصفحَ أبداً،
 * والـmiddleware يسمح بهذا الطلب وحده دون جلسة.
 */
export function scheduleContinue(request, job) {
  const url = new URL(request.url);
  const proto = request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const target = `${proto}://${host}/api/sync/job?action=continue&id=${job.id}`;
  const headers = { "x-job-token": job.token };
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const promise = fetch(target, { headers, signal: AbortSignal.timeout(280_000) }).catch(() => {});
  void schedule(request, promise);
}

/** حلقة الاستمرار داخل استدعاء واحد طويل: دفعات متتالية حتى تنتهي المهمة أو تقترب مهلة الدالة. */
export async function runContinueLoop(job, totalBudgetMs = 270_000) {
  const end = Date.now() + totalBudgetMs;
  let current = job;
  while (current?.status === "running" && Date.now() < end) {
    const done = await advanceJob(current, Math.min(20_000, end - Date.now()));
    if (done) break;
    current = await readJob(current.id);
  }
  return current;
}

export { accessToken };
