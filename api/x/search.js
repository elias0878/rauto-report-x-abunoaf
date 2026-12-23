import { accessToken, failure, json, toResults, TWEET_FIELDS, xGet } from "../../lib/x.js";

// بحث X الرسمي في آخر 7 أيام. كل منشور يُقرأ يُحسب من رصيد حساب المطوّر.
export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const raw = (params.get("q") ?? "").trim();
  if (!raw || raw.length > 480) return json({ error: "أدخل عبارة بحث لا تتجاوز 480 حرفاً." }, 400);
  const day = (name) => raw.match(new RegExp(`(?:^|\\s)${name}:(\\d{4}-\\d{2}-\\d{2})(?=\\s|$)`, "i"))?.[1];
  const [since, until] = [day("since"), day("until")];
  const query = raw.replace(/(?:^|\s)(?:since|until):\d{4}-\d{2}-\d{2}(?=\s|$)/gi, " ").trim();
  const oldest = Date.now() - 7 * 864e5 + 60_000;
  const start = since ? Math.max(Date.parse(`${since}T00:00:00Z`), oldest) : null;
  const end = until ? Math.min(Date.parse(`${until}T00:00:00Z`), Date.now() - 30_000) : null;
  if (end && end <= Math.max(start ?? 0, oldest)) return json({ error: "بحث X API يغطي آخر 7 أيام فقط. اختر تاريخاً أحدث." }, 400);
  try {
    const data = await xGet(
      "/2/tweets/search/recent",
      {
        query,
        max_results: "20",
        ...TWEET_FIELDS,
        ...(start ? { start_time: new Date(start).toISOString() } : {}),
        ...(end ? { end_time: new Date(end).toISOString() } : {}),
        ...(params.get("cursor") ? { next_token: params.get("cursor") } : {}),
      },
      await accessToken(request),
    );
    return json({ results: toResults(data), cursor: data.meta?.next_token ?? null });
  } catch (e) {
    return failure(e);
  }
}
