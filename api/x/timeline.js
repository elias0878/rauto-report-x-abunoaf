import { accessToken, failure, json, toResults, TWEET_FIELDS, xGet } from "../../lib/x.js";

// منشورات حساب عبر X API. المؤشر يحمل معرّف الحساب حتى لا يُطلب (ويُحسب) مع كل صفحة.
export async function GET(request) {
  const params = new URL(request.url).searchParams;
  const handle = params.get("handle") ?? "";
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return json({ error: "اسم الحساب غير صالح." }, 400);
  try {
    const token = await accessToken(request);
    let [id, next] = (params.get("cursor") ?? "").split("|");
    if (!id) id = (await xGet(`/2/users/by/username/${handle}`, {}, token)).data?.id;
    if (!/^\d+$/.test(id ?? "")) return json({ error: `الحساب @${handle} غير موجود.` }, 404);
    const data = await xGet(`/2/users/${id}/tweets`, { max_results: "50", ...TWEET_FIELDS, ...(next ? { pagination_token: next } : {}) }, token);
    return json({ results: toResults(data), cursor: data.meta?.next_token ? `${id}|${data.meta.next_token}` : null });
  } catch (e) {
    return failure(e);
  }
}
