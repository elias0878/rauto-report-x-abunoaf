// مهام الخادم الطويلة: استخراج حسابات وبحث يعملان على الخادم حتى النهاية.
// الإنشاء ينفذ دفعة أولى قصيرة ثم يجدول استمراراً ذاتياً بمفتاح موقّع،
// والتصويت (GET) يعيد الحالة والمنشورات الجديدة، ويعيد الإحياء إن سكتت السلسلة.
import {
  accountId,
  advanceJob,
  createJob,
  getJob,
  kvAvailable,
  listJobs,
  readPosts,
  runContinueLoop,
  scheduleContinue,
  stopJob,
  summarize,
} from "../../lib/sync.js";
import { json } from "../../lib/x.js";

const unavailable = () => json({ error: "مهام الخادم غير مفعّلة بعد على الخادم (يلزم ربط مخزن دائم). يعمل الاستخراج داخل المتصفح.", code: "sync_unavailable" }, 503);
const STALE_MS = 45_000;

async function snapshot(request, job, since) {
  const { posts, nextSeq } = await readPosts(job.id, since);
  return json({ job: summarize(job), posts, nextSeq });
}

export async function GET(request) {
  if (!kvAvailable()) return unavailable();
  const params = new URL(request.url).searchParams;
  const id = params.get("id");

  // استمرار ذاتي: لا جلسة متصفح هنا، والافتراضي أن الـmiddleware تحقق من الرمز قبل الوصول
  if (params.get("action") === "continue") {
    const job = id ? await getJob(id).catch(() => null) : null;
    if (!job) return json({ error: "المهمة غير موجودة." }, 404);
    if (request.headers.get("x-job-token") !== job.token) return json({ error: "رمز استمرار غير صالح." }, 401);
    if (job.status === "running") {
      const finished = await runContinueLoop(job);
      if (finished?.status === "running") scheduleContinue(request, finished);
      return json({ job: summarize(finished ?? job) });
    }
    return json({ job: summarize(job) });
  }

  try {
    if (!id) {
      const jobs = await listJobs(await accountId());
      return json({ jobs });
    }
    const job = await getJob(id);
    if (!job) return json({ error: "المهمة غير موجودة." }, 404);
    // إن سكتت سلسلة الاستمرار (نشرٌ جديد مثلاً) أعادت هذه القراءة إحياءها
    if (job.status === "running" && Date.now() - (job.updatedAt ?? 0) > STALE_MS) scheduleContinue(request, job);
    return snapshot(request, job, params.get("since") ?? 0);
  } catch {
    return unavailable();
  }
}

export async function POST(request) {
  if (!kvAvailable()) return unavailable();
  const body = await request.json().catch(() => null);
  if (!body?.action) return json({ error: "طلب غير صالح." }, 400);
  try {
    if (body.action === "create") {
      const { kind, params } = body;
      if (kind === "extract") {
        if (!/^[A-Za-z0-9_]{1,20}$/.test(params?.handle ?? "") || !Array.isArray(params.timelines) || !params.timelines.length)
          return json({ error: "بيانات استخراج غير صالحة." }, 400);
      } else if (kind === "search") {
        if (!String(params?.query ?? "").trim() || params.query.length > 480) return json({ error: "عبارة بحث غير صالحة." }, 400);
        params.source = params.source === "xapi" ? "xapi" : "free";
      } else {
        return json({ error: "نوع مهمة غير معروف." }, 400);
      }
      const job = await createJob(request, body);
      // دفعة أولى قصيرة داخل الطلب نفسه، ثم تتولى السلسلة الباقي على الخادم
      if (job.status === "running") {
        await advanceJob(job, 2500);
        if (job.status === "running") scheduleContinue(request, job);
      }
      return snapshot(request, job, 0);
    }
    if (body.action === "stop") {
      const job = body.id ? await stopJob(body.id) : null;
      if (!job) return json({ error: "المهمة غير موجودة." }, 404);
      return json({ job: summarize(job) });
    }
    if (body.action === "continue" && body.id) {
      const job = await getJob(body.id);
      if (!job) return json({ error: "المهمة غير موجودة." }, 404);
      if (request.headers.get("x-job-token") !== job.token) return json({ error: "رمز استمرار غير صالح." }, 401);
      if (job.status === "running") {
        const finished = await runContinueLoop(job);
        if (finished?.status === "running") scheduleContinue(request, finished);
        return json({ job: summarize(finished ?? job) });
      }
      return json({ job: summarize(job) });
    }
    return json({ error: "إجراء غير معروف." }, 400);
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "خطأ في الخادم.", code: "server" }, 500);
  }
}
