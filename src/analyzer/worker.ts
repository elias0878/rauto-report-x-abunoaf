import lexiconUrl from "../generated/lexicon.json?url";
import modelUrl from "../generated/model.json?url";
import { Engine, type Analysis, type EngineOptions } from "./engine";

export type WorkerRequest = { type: "run"; job: number; items: { id: string; text: string }[]; options: EngineOptions } | { type: "cancel" };
export type WorkerReply = { type: "batch"; job: number; results: Analysis[]; done: number; total: number } | { type: "error"; job: number; message: string };

const load = async (url: string) => {
  const res = await fetch(url);
  if (!res.ok || !res.headers.get("content-type")?.includes("json")) throw new Error("تعذّر تحميل بيانات المحلل. أعد تحميل الصفحة، وإن انتهت جلستك فسجّل الدخول.");
  return res.json();
};

let engine: Promise<Engine> | null = null;
let current = 0;
const reply = (m: WorkerReply) => postMessage(m);

onmessage = async ({ data }: MessageEvent<WorkerRequest>) => {
  if (data.type === "cancel") {
    current = 0;
    return;
  }
  const { job, items, options } = data;
  current = job;
  try {
    engine ??= Promise.all([load(modelUrl), load(lexiconUrl)]).then(([model, lexicon]) => new Engine(model, lexicon));
    const e = await engine;
    if (current !== job) return;
    e.configure(options);
    for (let i = 0; i < items.length; i += 100) {
      const results = items.slice(i, i + 100).map((p) => e.analyze(p.id, p.text));
      reply({ type: "batch", job, results, done: Math.min(items.length, i + 100), total: items.length });
      // يعطي فرصة لاستلام أمر إلغاء أو مهمة أحدث
      await new Promise((r) => setTimeout(r));
      if (current !== job) return;
    }
  } catch (err) {
    engine = null;
    reply({ type: "error", job, message: err instanceof Error ? err.message : String(err) });
  }
};
