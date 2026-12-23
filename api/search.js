// Resilient multi-engine sentence search for X posts.
// Order:
// 1. Bing RSS (XML, much less likely to captcha on serverless IPs)
// 2. Bing HTML
// 3. DuckDuckGo Lite HTML
// Matching post URLs are hydrated via FxTwitter's public single-post endpoint.

const decodeHtml = (s = "") => s
  .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const textOf = (html = "") => decodeHtml(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

const STATUS_RE = /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/i;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function unwrapBingUrl(href) {
  try {
    const u = new URL(href, "https://www.bing.com");
    const wrapped = u.searchParams.get("u");
    if (wrapped?.startsWith("a1")) return Buffer.from(wrapped.slice(2), "base64url").toString("utf8");
    return u.href;
  } catch { return ""; }
}

function unwrapDdgUrl(href) {
  try {
    const u = new URL(href, "https://lite.duckduckgo.com");
    return u.searchParams.get("uddg") || u.href;
  } catch { return ""; }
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

function parseBingHtml(html) {
  const blocks = html.match(/<li\b[^>]*class=["'][^"']*\bb_algo\b[^"']*["'][\s\S]*?<\/li>/gi) || [];
  const found = [];
  for (const block of blocks) {
    const anchor = block.match(/<h2\b[^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    const url = unwrapBingUrl(decodeHtml(anchor[1]));
    const m = url.match(STATUS_RE);
    if (!m) continue;
    const snippetMatch = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    found.push({ handle: m[1], id: m[2], title: textOf(anchor[2]), snippet: textOf(snippetMatch?.[1] || "") });
  }
  return found;
}

function parseDdgLite(html) {
  const found = [];
  const linkRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*class=["'][^"']*\bresult-link\b[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const url = unwrapDdgUrl(decodeHtml(m[1]));
    const match = url.match(STATUS_RE);
    if (!match) continue;
    found.push({ handle: match[1], id: match[2], title: textOf(m[2]), snippet: "" });
  }
  // Fallback generic link scan if class order changed
  if (!found.length) {
    const anyRe = /https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/gi;
    while ((m = anyRe.exec(html)) !== null) {
      found.push({ handle: m[1], id: m[2], title: "", snippet: "" });
    }
  }
  return found;
}

function parseFilters(raw) {
  let q = raw.trim();
  const from = q.match(/(?:^|\s)from:([A-Za-z0-9_]{1,15})(?=\s|$)/i)?.[1];
  const since = q.match(/(?:^|\s)since:(\d{4}-\d{2}-\d{2})(?=\s|$)/i)?.[1];
  const until = q.match(/(?:^|\s)until:(\d{4}-\d{2}-\d{2})(?=\s|$)/i)?.[1];
  q = q.replace(/(?:^|\s)(?:from:[A-Za-z0-9_]{1,15}|since:\d{4}-\d{2}-\d{2}|until:\d{4}-\d{2}-\d{2})(?=\s|$)/gi, " ").replace(/\s+/g, " ").trim();
  return { q, from, since, until };
}

function buildQueries(parsed) {
  const { q, from, since, until } = parsed;
  const dates = [since && `after:${since}`, until && `before:${until}`].filter(Boolean).join(" ");
  const queries = [];
  if (from) {
    queries.push({ label: "from-x", query: [`site:x.com/${from}/status`, q, dates].filter(Boolean).join(" ") });
    queries.push({ label: "from-twitter", query: [`site:twitter.com/${from}/status`, q, dates].filter(Boolean).join(" ") });
  } else {
    // Verified live: Bing RSS returns real X status URLs for `site:x.com status <sentence>`
    queries.push({ label: "x-status", query: [`site:x.com status`, q, dates].filter(Boolean).join(" ") });
    queries.push({ label: "twitter-status", query: [`site:twitter.com status`, q, dates].filter(Boolean).join(" ") });
  }
  return queries;
}

async function searchBingRss(query) {
  const url = `https://www.bing.com/search?format=rss&count=25&setlang=ar&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8", "Accept-Language": "ar,en-US;q=0.9" },
    signal: AbortSignal.timeout(9000)
  });
  if (!r.ok) throw new Error(`bing-rss HTTP ${r.status}`);
  const xml = await r.text();
  if (!/<item>/i.test(xml)) throw new Error("bing-rss empty");
  return parseBingRss(xml);
}

async function searchBingHtml(query) {
  const url = `https://www.bing.com/search?count=25&setlang=ar&q=${encodeURIComponent(query)}`;
  const r = await fetch(url, {
    headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "ar,en-US;q=0.9" },
    signal: AbortSignal.timeout(9000)
  });
  if (!r.ok) throw new Error(`bing-html HTTP ${r.status}`);
  const html = await r.text();
  if (/challenge-form|anomaly-modal|unusual traffic|captcha/i.test(html)) throw new Error("bing-html challenged");
  return parseBingHtml(html);
}

async function searchDdgLite(query) {
  const r = await fetch("https://lite.duckduckgo.com/lite/", {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", "Accept-Language": "ar,en-US;q=0.9" },
    body: `q=${encodeURIComponent(query)}&kl=wt-wt`,
    signal: AbortSignal.timeout(9000)
  });
  if (!r.ok) throw new Error(`ddg-lite HTTP ${r.status}`);
  const html = await r.text();
  return parseDdgLite(html);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=45, stale-while-revalidate=90");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });

  const params = new URL(req.url, "https://app.invalid").searchParams;
  const raw = (params.get("q") || "").trim();
  if (!raw || raw.length > 240) return res.status(400).json({ error: "أدخل عبارة بحث لا تتجاوز 240 حرفاً." });

  const parsed = parseFilters(raw);
  const { from, since, until } = parsed;
  const queryPlan = buildQueries(parsed);

  let links = [];
  let usedEngine = "none";
  let usedMode = "none";
  const errors = [];

  for (const step of queryPlan) {
    for (const [name, fn] of [
      ["bing-rss", searchBingRss],
      ["bing-html", searchBingHtml],
      ["ddg-lite", searchDdgLite]
    ]) {
      try {
        const r = await fn(step.query);
        if (r.length) {
          links = r;
          usedEngine = name;
          usedMode = step.label;
          break;
        }
      } catch (e) {
        errors.push(`${name}: ${String(e?.message || e)}`);
      }
    }
    if (links.length) break;
  }

  const unique = [...new Map(links.map((item) => [item.id, item])).values()].slice(0, 20);
  const hydrated = await Promise.all(unique.map(async (item) => {
    try {
      const r = await fetch(`https://api.fxtwitter.com/2/status/${item.id}`, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; PublicPostSearch/1.0)" },
        signal: AbortSignal.timeout(9000)
      });
      if (!r.ok) return null;
      const data = await r.json();
      const post = data?.status;
      if (!post?.id || !post?.author?.screen_name) return null;
      const handle = post.author.screen_name.toLowerCase();
      if (from && handle !== from.toLowerCase()) return null;
      const timestamp = Number(post.created_timestamp || 0) * 1000;
      if (since && timestamp && timestamp < Date.parse(`${since}T00:00:00Z`)) return null;
      if (until && timestamp && timestamp >= Date.parse(`${until}T00:00:00Z`)) return null;
      return post;
    } catch { return null; }
  }));

  const results = hydrated.filter(Boolean);
  return res.status(200).json({
    results,
    cursor: null,
    source: `web-index:${usedEngine}`,
    mode: usedMode,
    indexed: true,
    foundLinks: unique.length,
    diagnostics: results.length ? undefined : errors.slice(0, 6)
  });
}
