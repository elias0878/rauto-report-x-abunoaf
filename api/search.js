// Best-effort, no-key fallback for X search when FxTwitter's search endpoint is down.
// Bing's public web index is not real-time or exhaustive; successful post URLs are
// hydrated through FxTwitter's public single-post endpoint before returning.
const decodeHtml = (s = "") => s
  .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&#x([\da-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));
const textOf = (html = "") => decodeHtml(html.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim());

function unwrapBingUrl(href) {
  try {
    const u = new URL(href, "https://www.bing.com");
    const wrapped = u.searchParams.get("u");
    if (wrapped?.startsWith("a1")) return Buffer.from(wrapped.slice(2), "base64url").toString("utf8");
    return u.href;
  } catch { return ""; }
}

function parseResults(html) {
  const blocks = html.match(/<li\b[^>]*class=["'][^"']*\bb_algo\b[^"']*["'][\s\S]*?<\/li>/gi) || [];
  const found = [];
  for (const block of blocks) {
    const anchor = block.match(/<h2\b[^>]*>\s*<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;
    const url = unwrapBingUrl(decodeHtml(anchor[1]));
    const match = url.match(/^https?:\/\/(?:www\.)?(?:x\.com|twitter\.com)\/([A-Za-z0-9_]{1,15})\/status\/(\d+)/i);
    if (!match) continue;
    const snippetMatch = block.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    found.push({ handle: match[1], id: match[2], title: textOf(anchor[2]), snippet: textOf(snippetMatch?.[1] || "") });
  }
  return found;
}

function buildBingQuery(raw) {
  let q = raw.trim();
  const from = q.match(/(?:^|\s)from:([A-Za-z0-9_]{1,15})(?=\s|$)/i)?.[1];
  const since = q.match(/(?:^|\s)since:(\d{4}-\d{2}-\d{2})(?=\s|$)/i)?.[1];
  const until = q.match(/(?:^|\s)until:(\d{4}-\d{2}-\d{2})(?=\s|$)/i)?.[1];
  q = q.replace(/(?:^|\s)(?:from:[A-Za-z0-9_]{1,15}|since:\d{4}-\d{2}-\d{2}|until:\d{4}-\d{2}-\d{2})(?=\s|$)/gi, " ").trim();
  const site = from ? `site:x.com/${from}/status` : "site:x.com/status";
  return { query: [site, q, since && `after:${since}`, until && `before:${until}`].filter(Boolean).join(" "), from, since, until };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=45, stale-while-revalidate=90");
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" });
  const params = new URL(req.url, "https://app.invalid").searchParams;
  const raw = (params.get("q") || "").trim();
  if (!raw || raw.length > 240) return res.status(400).json({ error: "أدخل عبارة بحث لا تتجاوز 240 حرفاً." });

  try {
    const { query, from, since, until } = buildBingQuery(raw);
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&count=20&setlang=ar`;
    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "ar,en-US;q=0.9,en;q=0.8",
        "Accept": "text/html,application/xhtml+xml"
      },
      signal: AbortSignal.timeout(12000)
    });
    if (!response.ok) throw new Error(`web index HTTP ${response.status}`);
    const html = await response.text();
    if (/challenge-form|anomaly-modal|unusual traffic|captcha/i.test(html)) throw new Error("web index challenged this request");
    const links = parseResults(html).slice(0, 12);
    const unique = [...new Map(links.map(item => [item.id, item])).values()];
    const hydrated = await Promise.all(unique.map(async item => {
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
    return res.status(200).json({ results, cursor: null, source: "web-index", indexed: true, foundLinks: unique.length });
  } catch (err) {
    return res.status(502).json({ error: "تعذّر الوصول إلى فهرس الويب البديل حالياً.", detail: String(err?.message || "") });
  }
}
