import { ApiError, server } from "./api";
import type { SyncPayload } from "./syncmerge";
import type { Post } from "./types";

/** واجهة المزامنة والسحابة: حالة الحساب على الخادم ومهام الخادم الطويلة. */
export interface ServerTimeline {
  status: string;
  cursor: string | null;
  pagesDone: number;
  fetched: number;
  error: { message: string; code?: string } | null;
}
export interface ServerJob {
  id: string;
  kind: string;
  status: "pending" | "running" | "done" | "error" | "stopped";
  params: {
    handle?: string;
    query?: string;
    source?: string;
    timelines?: { name: string; pages: number }[];
    [k: string]: unknown;
  };
  fetched: number;
  pagesDone: number;
  postChunks: number;
  timelines?: Record<string, ServerTimeline>;
  warnings: string[];
  error: { message: string; code?: string } | null;
  createdAt: number;
  updatedAt: number;
}
export interface JobSnapshot {
  job: ServerJob;
  posts: Post[];
  nextSeq: number;
}

let avail: boolean | null = null;
export async function syncAvailable(force = false): Promise<boolean> {
  if (avail !== null && !force) return avail;
  try {
    await server("/api/sync/state");
    avail = true;
  } catch (e) {
    if (e instanceof ApiError && e.code === "app_session") throw e;
    avail = false;
  }
  return avail;
}
export const syncUsable = () => avail === true;

export const stateGet = async (): Promise<{ rev: number; updatedAt: number | null; payload: SyncPayload | null }> => server("/api/sync/state");
export const statePut = (rev: number | null, payload: SyncPayload): Promise<{ rev: number; updatedAt: number }> =>
  server("/api/sync/state", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ rev, payload }) });

export const jobCreate = (kind: string, params: object): Promise<JobSnapshot> =>
  server("/api/sync/job", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "create", kind, params }) });
export const jobGet = (id: string, since: number): Promise<JobSnapshot> => server(`/api/sync/job?id=${encodeURIComponent(id)}&since=${since}`);
export const jobList = async (): Promise<ServerJob[]> => (await server("/api/sync/job")).jobs as ServerJob[];
export const jobStop = (id: string): Promise<{ job: ServerJob }> =>
  server("/api/sync/job", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "stop", id }) });

const SEQ_KEY = "xrd.jobSeq.v1";
function readSeqs(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(SEQ_KEY) ?? "{}");
  } catch {
    return {};
  }
}
export const jobSeq = (id: string): number => readSeqs()[id] ?? 0;
export function setJobSeq(id: string, seq: number) {
  try {
    const all = { ...readSeqs(), [id]: seq };
    const keys = Object.keys(all).slice(-60);
    localStorage.setItem(SEQ_KEY, JSON.stringify(Object.fromEntries(keys.map((k) => [k, all[k]]))));
  } catch {
    /* التخزين ممتلئ: يكفي تذكّر الجلسة الحالية */
  }
}
