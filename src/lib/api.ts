import type { Media, Post, Profile, Timeline } from "./types";

const FX1 = "https://api.fxtwitter.com";
const FX = `${FX1}/2`;
const VX = "https://api.vxtwitter.com/Twitter/status";
const TIMEOUT = 20_000;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code = "",
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const aborted = () => new DOMException("Aborted", "AbortError");

export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(aborted());
    const stop = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });
}

interface Reply {
  status: number;
  // البيانات تأتي من مصادر خارجية وتُفحص في دوال التحويل
  data: any;
}

const timeoutSignal = (ms: number): AbortSignal => {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
};
const backoffMs = (status: number, attempt: number) => {
  const base = status === 429 ? 3000 : 800;
  const cap = status === 429 ? 20000 : 12000;
  return Math.min(cap, base * 2 ** attempt) + Math.random() * 300;
};

/**
 * المصدر متقلب: يعيد أحياناً 404 أو 429 أو 5xx (بما فيها 503) لحساب موجود ثم يعمل بعد ثوانٍ،
 * فنعيد المحاولة بتراجع أُسّي قبل الحكم، ولا نتوقف عند أول عثرة.
 */
async function getJson(url: string, signal?: AbortSignal, retries = 3, retry404 = 0): Promise<Reply> {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw aborted();
    const timeout = timeoutSignal(TIMEOUT);
    const combined = signal ? (typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : timeout) : timeout;
    try {
      const res = await fetch(url, { signal: combined });
      const again = res.status === 404 ? attempt < retry404 : (res.status === 429 || res.status >= 500) && attempt < retries;
      if (again) {
        await sleep(backoffMs(res.status, attempt), signal);
        continue;
      }
      return { status: res.status, data: await res.json().catch(() => null) };
    } catch (e) {
      if (signal?.aborted) throw aborted();
      if (attempt >= retries) throw new ApiError("تعذّر الاتصال بمصدر البيانات. تحقق من الإنترنت أو من حاجب الإعلانات.", 0);
      await sleep(backoffMs(0, attempt), signal);
    }
  }
}

function sourceError(status: number): ApiError {
  if (status === 429) return new ApiError("تم تجاوز حد الطلبات مؤقتاً. انتظر دقيقة ثم أعد المحاولة.", 429);
  if (status >= 500) return new ApiError(`مصدر البيانات (fxtwitter) متوقف مؤقتاً عن هذا الطلب (${status}). أعد المحاولة بعد قليل.`, status);
  return new ApiError(`مصدر البيانات أعاد خطأ (${status}). أعد المحاولة بعد قليل.`, status);
}

export const notVisible = (handle: string) => new ApiError(`مصدر البيانات لا يرى الحساب @${handle} الآن. تأكد من الاسم، أو أعد المحاولة بعد دقيقة إن كان الحساب موجوداً.`, 404, "not_visible");

/** يحوّل منشوراً من صيغة fxtwitter، ويُرجع null للمحذوف أو الناقص. */
export function toPost(raw: any, owner: string | null): Post | null {
  if (!raw?.id || !raw.author?.screen_name || raw.type === "tombstone") return null;
  const handle: string = raw.author.screen_name;
  const media: any[] = Array.isArray(raw.media?.all) ? raw.media.all : [];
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
    sensitive: !!raw.possibly_sensitive,
    media: media
      .filter((m) => m?.url)
      .map((m): Media => {
        const moving = m.type === "video" || m.type === "gif";
        return { type: moving ? m.type : "photo", url: m.url, thumb: moving ? (m.thumbnail_url ?? "") : String(m.url).replace("name=orig", "name=small") };
      }),
    replyTo: raw.replying_to?.screen_name ? { handle: raw.replying_to.screen_name, id: String(raw.replying_to.status ?? "") } : null,
    quote: raw.quote?.author?.screen_name ? { url: raw.quote.url ?? "", handle: raw.quote.author.screen_name, text: raw.quote.text ?? "" } : null,
    repostedBy: raw.reposted_by?.screen_name ?? null,
    owner: owner ? owner.toLowerCase() : null,
  };
}
const toPosts = (list: any, owner: string | null) => (Array.isArray(list) ? list : []).map((r) => toPost(r, owner)).filter((p) => p !== null);

/** يحوّل منشوراً من صيغة vxtwitter (المصدر الاحتياطي). */
export function fromVx(r: any): Post | null {
  if (!r?.tweetID) return null;
  return {
    id: String(r.tweetID),
    url: `https://x.com/${r.user_screen_name}/status/${r.tweetID}`,
    text: r.text ?? "",
    createdAt: (r.date_epoch ?? 0) * 1000,
    author: { handle: r.user_screen_name, name: r.user_name ?? r.user_screen_name, avatar: r.user_profile_image_url ?? "" },
    likes: r.likes ?? 0,
    reposts: r.retweets ?? 0,
    replies: r.replies ?? 0,
    quotes: 0,
    views: null,
    lang: r.lang ?? "",
    sensitive: !!r.possibly_sensitive,
    media: (r.media_extended ?? []).map((m: any) => ({ type: m.type === "video" || m.type === "gif" ? m.type : "photo", url: m.url, thumb: m.thumbnail_url ?? m.url })),
    replyTo: r.replyingTo ? { handle: r.replyingTo, id: String(r.replyingToID ?? "") } : null,
    quote: r.qrt ? { url: r.qrt.tweetURL ?? "", handle: r.qrt.user_screen_name ?? "", text: r.qrt.text ?? "" } : null,
    repostedBy: null,
    owner: null,
  };
}

/** null: لا يراه أي من مساري المصدر الآن. لا يعني ذلك أن الحساب غير موجود، فقد تعمل منشوراته. */
export async function getProfile(handle: string, signal?: AbortSignal): Promise<Profile | null> {
  let failure: ApiError | null = null;
  for (const base of [`${FX}/profile`, FX1]) {
    const { status, data } = await getJson(`${base}/${encodeURIComponent(handle)}`, signal, 1).catch((e) => {
      if (isAbort(e)) throw e;
      failure = e;
      return { status: 0, data: null };
    });
    if (data?.reason === "suspended") throw new ApiError(`الحساب @${handle} موقوف.`, 404, "suspended");
    const u = data?.user;
    if (status === 200 && u?.screen_name)
      return {
        handle: u.screen_name,
        name: u.name ?? u.screen_name,
        avatar: u.avatar_url ?? "",
        banner: u.banner_url ?? "",
        bio: u.description ?? "",
        followers: u.followers ?? 0,
        following: u.following ?? 0,
        statuses: u.statuses ?? u.tweets ?? 0,
        joined: Date.parse(u.joined) || 0,
        protected: !!u.protected,
        verified: !!u.verification?.verified,
      };
    if (status && status !== 404) failure = sourceError(status);
  }
  if (failure) throw failure;
  return null;
}

export interface Page {
  posts: Post[];
  cursor: string | null;
}

export async function getTimelinePage(handle: string, timeline: Timeline, cursor: string | null, signal?: AbortSignal): Promise<Page> {
  if (timeline === "xapi") {
    const q = new URLSearchParams({ handle });
    if (cursor) q.set("cursor", cursor);
    return serverPage(`/api/x/timeline?${q}`, handle, signal);
  }
  const q = new URLSearchParams({ count: "100" });
  if (timeline === "replies") q.set("with_replies", "true");
  if (cursor) q.set("cursor", cursor);
  const { status, data } = await getJson(`${FX}/profile/${encodeURIComponent(handle)}/${timeline === "media" ? "media" : "statuses"}?${q}`, signal, 4, 3);
  if (status === 204 || (status === 404 && timeline === "media" && !cursor)) return { posts: [], cursor: null };
  // 404 في وسط الخط الزمني خلل في المصدر وليس نهايته، فلا نعدّه اكتمالاً
  if (status === 404) throw notVisible(handle);
  if (status !== 200 || !Array.isArray(data?.results)) throw sourceError(status);
  return { posts: toPosts(data.results, handle), cursor: data.cursor?.bottom ?? null };
}

export async function getReplies(id: string, cursor: string | null, signal?: AbortSignal): Promise<Page> {
  const q = new URLSearchParams({ ranking_mode: "recency" });
  if (cursor) q.set("cursor", cursor);
  const { status, data } = await getJson(`${FX}/conversation/${id}?${q}`, signal);
  if (status === 404) return { posts: [], cursor: null };
  if (status !== 200) throw sourceError(status);
  return { posts: toPosts(data?.replies, null), cursor: data?.cursor?.bottom ?? null };
}

type Presence = "found" | "missing" | "unknown";

async function lookupFx(id: string, signal?: AbortSignal): Promise<{ state: Presence; post: Post | null }> {
  const { status, data } = await getJson(`${FX}/status/${id}`, signal, 1);
  const post = status === 200 ? toPost(data?.status, null) : null;
  if (post) return { state: "found", post };
  return { state: status === 404 || (status === 200 && data?.status?.type === "tombstone") ? "missing" : "unknown", post: null };
}
async function lookupVx(id: string, signal?: AbortSignal): Promise<{ state: Presence; post: Post | null }> {
  const { status, data } = await getJson(`${VX}/${id}`, signal, 0);
  const post = status === 200 ? fromVx(data) : null;
  if (post) return { state: "found", post };
  // للمنشور المفقود يعيد vxtwitter صفحة HTML برمز 200، فتكون data فارغة
  return { state: status === 200 || status === 404 ? "missing" : "unknown", post: null };
}
const unknown = (e: unknown) => {
  if (isAbort(e)) throw e;
  return { state: "unknown" as Presence, post: null };
};

export async function getPost(id: string, signal?: AbortSignal): Promise<Post | null> {
  const fx = await lookupFx(id, signal).catch(unknown);
  return fx.post ?? (await lookupVx(id, signal).catch(unknown)).post;
}

/** منشور معروف منذ 2006: إن لم يجده المصدر فالمصدر متعطل، ولا يصح الحكم بالحذف. */
const CANARY = "20";
export async function sourcesHealthy(signal?: AbortSignal): Promise<boolean> {
  const [fx, vx] = await Promise.all([lookupFx(CANARY, signal).catch(unknown), lookupVx(CANARY, signal).catch(unknown)]);
  return fx.state === "found" && vx.state === "found";
}
/** لا يُعد المنشور مفقوداً إلا إذا أكد المصدران ذلك. */
export async function checkPresence(id: string, signal?: AbortSignal): Promise<Presence> {
  const fx = await lookupFx(id, signal).catch(unknown);
  if (fx.state === "found") return "found";
  const vx = await lookupVx(id, signal).catch(unknown);
  if (vx.state === "found") return "found";
  if (fx.state !== "missing" || vx.state !== "missing") return "unknown";
  // المصدر يعيد 404 خاطئاً أحياناً، فنسأله مرة ثانية قبل تعليم المنشور
  await sleep(1200, signal);
  return (await lookupFx(id, signal).catch(unknown)).state;
}

/** طلب إلى خادم الأداة. يميّز انتهاء جلسة الأداة عن بقية الأخطاء. */
export async function server(path: string, init?: RequestInit): Promise<any> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch (e) {
    if (isAbort(e)) throw e;
    throw new ApiError("تعذّر الاتصال بخادم الأداة.", 0);
  }
  if (res.status === 204) return null;
  const data = res.headers.get("content-type")?.includes("json") ? await res.json().catch(() => null) : null;
  if (data === null || data.code === "app_session") throw new ApiError("انتهت جلستك في الأداة. سجّل الدخول من جديد، وبياناتك المحلية محفوظة.", 401, "app_session");
  if (!res.ok) throw new ApiError(data.error || `خطأ في الخادم (${res.status}).`, res.status, data.code);
  return data;
}
async function serverPage(path: string, owner: string | null, signal?: AbortSignal): Promise<Page> {
  await (await import("../state/xaccount")).ensureFresh();
  const data = await server(path, { signal });
  return { posts: toPosts(data.results, owner), cursor: data.cursor ?? null };
}

/** يجرّب البحث المجاني أولاً، ثم X API إن كان الحساب مربوطاً. */
export async function searchPosts(query: string, cursor: string | null, useXApi: boolean, signal?: AbortSignal): Promise<Page & { source: "free" | "xapi" }> {
  if (!useXApi) {
    const q = new URLSearchParams({ q: query, feed: "latest", count: "50" });
    if (cursor) q.set("cursor", cursor);
    const { status, data } = await getJson(`${FX}/search?${q}`, signal, 3);
    if (status === 200 && Array.isArray(data?.results)) return { posts: toPosts(data.results, null), cursor: data.cursor?.bottom ?? null, source: "free" };
    if (status === 404) return { posts: [], cursor: null, source: "free" };
    if (status === 429) throw sourceError(status);
    throw new ApiError("البحث المجاني متوقف حالياً من المصدر (fxtwitter).", 503, "search_unavailable");
  }
  const q = new URLSearchParams({ q: query });
  if (cursor) q.set("cursor", cursor);
  return { ...(await serverPage(`/api/x/search?${q}`, null, signal)), source: "xapi" };
}
