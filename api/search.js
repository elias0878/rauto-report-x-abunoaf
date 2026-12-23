// Upgraded multi-engine, phrase-aware fallback for X search when FxTwitter's search endpoint is down.
// Supports exact-sentence search ("...") with automatic keyword fallback across Bing & DuckDuckGo HTML.
// Matching post URLs are hydrated through FxTwitter's public single-post endpoint before returning.

const decodeHtml = (s = "") => s
  .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const textOf = (html = "") => decodeHtml(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

const STATUS_RE = /^https?:\/\/(?:www\.|mobile\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/i;

const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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
    const u = new URL(href, "https://html.duckduckgo.com");
    const uddg = u.searchParams.get("uddg");
    if (uddg) return uddg;
    return u.href;
  } catch { return ""; }
}

function parseBingResults(html) {
  const blocks = html.match(/<li\b[^>]*class=["'][^"']*\bb_algo\b[^"']*["'][\s\S]*?<\/li>/gi) || [];
  const found = [];
  for (const block of blocks) {
    const anchor = block.match(/<h2\b[^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    const url = unwrapBingUrl(decodeHtml(anchor[1]));
    const match = url.match(STATUS_RE);
    if (!match) continue;
    const snippetMatch = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    found.push({ handle: match[1], id: match[2], title: textOf(anchor[2]), snippet: textOf(snippetMatch?.[1] || "") });
  }
  return found;
}

function parseDdgResults(html) {
  const found = [];
  const linkRe = /<a\b[^>]*class=["'][^"']*\bresult__a\b[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = linkRe.exec(html)) !== null) {
    const url = unwrapDdgUrl(decodeHtml(m[1]));
    const match = url.match(STATUS_RE);
    if (!match) continue;
    found.push({ handle: match[1], id: match[2], title: textOf(m[2]), snippet: "" });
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
  const site = from ? `site:x.com/${from}/status` : `(site:x.com OR site:twitter.com) inurl:status`;
  const dates = [since && `after:${since}`, until && `before:${until}`].filter(Boolean).join(" ");
  const queries = [];

  const isMultiWord = q.includes(" ") && !q.startsWith('"') && !q.endsWith('"');
  if (isMultiWord) {
    // 1) Try exact sentence first
    queries.push({ label: "exact-phrase", query: [site, `"${q}"`, dates].filter(Boolean).join(" ") });
  }
  // 2) Fallback: unquoted sentence words (all words matched flexibly)
  if (q) {
    queries.push({ label: "keywords", query: [site, q, dates].filter(Boolean).join(" ") });
  }
  return queries;
}

async function searchBing(query) {
  const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=25&setlang=ar`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
      "Accept": "text/html,application/xhtml+xml"
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`bing HTTP ${response.status}`);
  const html = await response.text();
  if (/challenge-form|anomaly-modal|unusual traffic|captcha/i.test(html)) throw new Error("bing challenged");
  return parseBingResults(html);
}

async function searchDdg(query) {
  const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=wt-wt`;
  const response = await fetch(url, {
    headers: {
      "User-Agent": UA,
      "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
      "Accept": "text/html,application/xhtml+xml"
    },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) throw new Error(`ddg HTTP ${response.status}`);
  const html = await response.text();
  return parseDdgResults(html);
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
    // Try Bing first
    try {
      const r = await searchBing(step.query);
      if (r.length) {
        links = r;
        usedEngine = "bing";
        usedMode = step.label;
        break;
      }
    } catch (e) { errors.push(String(e?.message || e)); }

    // Fallback to DuckDuckGo HTML
    try {
      const r = await searchDdg(step.query);
      if (r.length) {
        links = r;
        usedEngine = "duckduckgo";
        usedMode = step.label;
        break;
      }
    } catch (e) { errors.push(String(e?.message || e)); }
  }

  if (!links.length && errors.length >= 2) {
    return res.status(502).json({ error: "تعذّر الوصول إلى فهارس البحث البديلة حالياً.", detail: errors.join(" | ") });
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
    foundLinks: unique.length
  });
}
