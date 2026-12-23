// X Search API:
// 1. Primary (accurate, real-time): Official X API v2 Recent Search when a Bearer Token is provided
//    via `x-x-bearer-token` header, `bearer` query param, or `process.env.X_BEARER_TOKEN`.
// 2. Fallback (no-key, best-effort): Bing RSS (`site:x.com status <query>`) -> FxTwitter hydration
//    WITH relevance filtering so unrelated posts are never presented as exact sentence matches.

const decodeHtml = (s = "") => s
  .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const textOf = (html = "") => decodeHtml(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

const STATUS_RE = /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/i;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function normalizeText(s = "") {
  return s
    .replace(/[\u200B-\u200F\uFEFF]/g, "")
    .normalize("NFKD")
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
    .toLowerCase();
}

function queryWords(q = "") {
  return normalizeText(q)
    .replace(/["'()]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function matchesRelevance(text, words) {
  if (!words.length) return true;
  const norm = normalizeText(text || "");
  const matched = words.filter((w) => norm.includes(w));
  return matched.length >= Math.min(1, words.length) && matched.length / words.length >= 0.5;
}

function parseFilters(raw) {
  let q = raw.trim();
  const from = q.match(/(?:^|\s)from:([A-Za-z0-9_]{1,15})(?=\s|$)/i)?.[1];
  const since = q.match(/(?:^|\s)since:(\d{4}-\d{2}-\d{2})(?=\s|$)/i)?.[1];
  const until = q.match(/(?:^|\s)until:(\d{4}-\d{2}-\d{2})(?=\s|$)/i)?.[1];
  q = q.replace(/(?:^|\s)(?:from:[A-Za-z0-9_]{1,15}|since:\d{4}-\d{2}-\d{2}|until:\d{4}-\d{2}-\d{2})(?=\s|$)/gi, " ").replace(/\s+/g, " ").trim();
  return { q, from, since, until };
}

function parseBingRss(xml) {
  const items = xml.match(/<item>[\s\S]*?<\/item>/gi) || [];
  const found = [];
  for (const item of items) {
    const linkMatch = item.match(/<link>([\s\S]*?)<\/link>/i);
    if (!linkMatch) continue;
    const url = decodeHtml(linkMatch[1].trim());
    const m = url.match(STATUS_RE);
    if (!m) continue;
    const titleMatch = item.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = item.match(/<description>([\s\S]*?)<\/description>/i);
    found.push({ handle: m[1], id: m[2], title: textOf(titleMatch?.[1] || ""), snippet: textOf(descMatch?.[1] || "") });
  }
  return found;
}

async function searchXApiV2(raw, parsed, bearer) {
  const parts = [];
  if (parsed.q) parts.push(parsed.q);
  if (parsed.from) parts.push(`from:${parsed.from}`);
  const xQuery = parts.join(" ").trim() || raw;

  const url = new URL("https://api.twitter.com/2/tweets/search/recent");
  url.searchParams.set("query", xQuery);
  url.searchParams.set("max_results", "20");
  url.searchParams.set("tweet.fields", "created_at,public_metrics,lang");
  url.searchParams.set("expansions", "author_id");
  url.searchParams.set("user.fields", "name,username,profile_image_url");
  if (parsed.since) url.searchParams.set("start_time", `${parsed.since}T00:00:00Z`);
  if (parsed.until) url.searchParams.set("end_time", `${parsed.until}T23:59:59Z`);

  const r = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${decodeURIComponent(bearer)}` },
    signal: AbortSignal.timeout(10000)
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new Error(`X API v2 HTTP ${r.status}: ${data?.detail || data?.title || "Unauthorized or rate-limited"}`);
  }

  const users = new Map((data?.includes?.users || []).map((u) => [u.id, u]));
  return (data?.data || []).map((tw) => {
    const u = users.get(tw.author_id) || {};
    const screenName = u.username || "unknown";
    const metrics = tw.public_metrics || {};
    return {
      id: tw.id,
      text: tw.text || "",
      url: `https://x.com/${screenName}/status/${tw.id}`,
      lang: tw.lang || "",
      created_timestamp: tw.created_at ? Math.floor(Date.parse(tw.created_at) / 1000) : 0,
      likes: metrics.like_count ?? 0,
      retweets: metrics.retweet_count ?? 0,
      replies: metrics.reply_count ?? 0,
      views: metrics.impression_count ?? null,
      author: {
        screen_name: screenName,
        name: u.name || screenName,
        avatar_url: u.profile_image_url || ""
      }
    };
  });
}

async function searchBingRss(query) {
  const url = `https://www.bing.com/search?format=rss&count=25&setlang=ar&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8", "Accept-Language": "ar,en-US;q=0.9" },
    signal: AbortSignal.timeout(9000)
  });
  if (!r.ok) throw new Error(`bing-rss HTTP ${r.status}`);
  const xml = await r.text();
  if (!/<item>/i.test(xml)) return [];
  return parseBingRss(xml);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-x-bearer-token");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const params = new URL(req.url, "https://app.invalid").searchParams;
  const raw = (params.get("q") || "").trim();
  if (!raw || raw.length > 240) return res.status(400).json({ error: "أدخل عبارة بحث لا تتجاوز 240 حرفاً." });

  const parsed = parseFilters(raw);
  const bearer = (req.headers?.["x-x-bearer-token"] || params.get("bearer") || process.env.X_BEARER_TOKEN || "").trim();

  // 1) Official X API v2 if connected via Bearer Token
  if (bearer) {
    try {
      const results = await searchXApiV2(raw, parsed, bearer);
      return res.status(200).json({
        results,
        cursor: null,
        source: "x-api-v2",
        authenticated: true,
        foundLinks: results.length
      });
    } catch (e) {
      return res.status(401).json({
        error: "فشل البحث عبر حساب X المرتبط. تحقق من صلاحية Bearer Token.",
        detail: String(e?.message || e)
      });
    }
  }

  // 2) Fallback: Bing RSS + FxTwitter hydration + strict text relevance filter
  const { q, from, since, until } = parsed;
  const dates = [since && `after:${since}`, until && `before:${until}`].filter(Boolean).join(" ");
  const queries = from
    ? [`site:x.com/${from}/status ${q} ${dates}`.trim(), `site:twitter.com/${from}/status ${q} ${dates}`.trim()]
    : [`site:x.com status ${q} ${dates}`.trim(), `site:twitter.com status ${q} ${dates}`.trim()];

  let links = [];
  for (const query of queries) {
    try {
      const r = await searchBingRss(query);
      if (r.length) { links = r; break; }
    } catch { /* try next */ }
  }

  const unique = [...new Map(links.map((item) => [item.id, item])).values()].slice(0, 20);
  const hydrated = await Promise.all(unique.map(async (item) => {
    try {
      const r = await fetch(`https://api.fxtwitter.com/2/status/${item.id}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; PublicPostSearch/1.0)" },
        signal: AbortSignal.timeout(8000)
      });
      if (!r.ok) return null;
      const data = await r.json();
      const post = data?.status;
      if (!post?.id || !post?.author?.screen_name) return null;
      if (from && post.author.screen_name.toLowerCase() !== from.toLowerCase()) return null;
      const timestamp = Number(post.created_timestamp || 0) * 1000;
      if (since && timestamp && timestamp < Date.parse(`${since}T00:00:00Z`)) return null;
      if (until && timestamp && timestamp >= Date.parse(`${until}T00:00:00Z`)) return null;
      return post;
    } catch { return null; }
  }));

  const words = queryWords(q);
  const allPosts = hydrated.filter(Boolean);
  const relevant = allPosts.filter((p) => matchesRelevance(p.text, words));

  return res.status(200).json({
    results: relevant,
    cursor: null,
    source: "web-index:bing-rss",
    authenticated: false,
    indexed: true,
    foundLinks: unique.length,
    hydratedCount: allPosts.length,
    filteredOutCount: allPosts.length - relevant.length,
    note: relevant.length
      ? undefined
      : "لم يُعثر على منشورات تطابق نص الجملة بدقة عبر الفهرس العام. للحصول على بحث فوري ودقيق 100% اربط حساب X عبر Bearer Token."
  });
}
