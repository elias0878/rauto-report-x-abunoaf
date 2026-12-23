import type { EngineOptions } from "../analyzer/engine";
import type { WorkerReply, WorkerRequest } from "../analyzer/worker";
import type { Decision, Post } from "../lib/types";
import { get, set, subscribe } from "./store";

/** كل عبارة رفضها المستخدم مرتين فأكثر تنخفض درجتها بنسبة قراراته. */
export function learnWeights(decisions: Iterable<Decision>): Record<string, number> {
  const counts: Record<string, { bad: number; safe: number }> = {};
  for (const d of decisions) {
    if (d.verdict === "skip") continue;
    for (const t of d.terms) {
      const c = (counts[t] ??= { bad: 0, safe: 0 });
      if (d.verdict === "violation") c.bad++;
      else c.safe++;
    }
  }
  const out: Record<string, number> = {};
  for (const [t, c] of Object.entries(counts)) if (c.safe >= 2 && c.safe > c.bad) out[t] = Math.round(((c.bad + 1) / (c.bad + c.safe + 1)) * 100) / 100;
  return out;
}

let worker: Worker | null = null;
let job = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const options = (): EngineOptions => {
  const { settings, decisions } = get();
  return { custom: settings.custom, ignore: settings.ignore, weights: settings.learn ? learnWeights(decisions.values()) : {} };
};

function start(posts: Post[]) {
  if (!posts.length) return;
  if (!worker) {
    worker = new Worker(new URL("../analyzer/worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.job !== job) return;
      if (data.type === "error") return set({ analyzing: null, analysisError: data.message });
      const analysis = new Map(get().analysis);
      for (const r of data.results) analysis.set(r.id, r);
      set({ analysis, analyzing: data.done < data.total ? { done: data.done, total: data.total } : null, analysisError: null });
      if (data.done >= data.total) schedule();
    };
    worker.onerror = () => {
      worker?.terminate();
      worker = null;
      set({ analyzing: null, analysisError: "تعذّر تشغيل المحلل في هذا المتصفح." });
    };
  }
  job++;
  set({ analyzing: { done: 0, total: posts.length }, analysisError: null });
  worker.postMessage({ type: "run", job, items: posts.map((p) => ({ id: p.id, text: p.text })), options: options() } satisfies WorkerRequest);
}

/** يحلل ما لم يُحلل بعد، بعد أن يهدأ وصول المنشورات. */
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const { posts, analysis, analyzing, analysisError } = get();
    if (!analyzing && !analysisError) start(posts.filter((p) => !analysis.has(p.id)));
  }, 150);
}
/** يعيد التحليل كاملاً بعد تغيير الكلمات أو القرارات. */
export const reanalyze = () => {
  set({ analysisError: null });
  start(get().posts);
};
export function initAnalysis() {
  let posts = get().posts;
  subscribe(() => {
    if (get().posts !== posts) {
      posts = get().posts;
      schedule();
    }
  });
}
