import { useSyncExternalStore } from "react";
import type { Analysis, CustomTerm } from "../analyzer/engine";
import { DEFAULT_FILTERS, type Filters } from "../lib/filters";
import type { AiReview, CaseFile, Cursors, Decision, LogEntry, Post, Profile, ReportJob } from "../lib/types";

export type Tab = "posts" | "review" | "report" | "cases" | "log" | "settings";
export const TABS: Tab[] = ["posts", "review", "report", "cases", "log", "settings"];

export interface Job {
  label: string;
  added: number;
  pages: number;
  progress: [number, number] | null;
  /** تعمل على خادم الأداة وتكمل بعد إغلاق الصفحة */
  server?: boolean;
}
export interface SyncStatus {
  available: boolean | null;
  rev: number;
  updatedAt: number | null;
  pushing: boolean;
  /** عدد دفعات مهام الخادم المستوردة محلياً (لتنبيه الشاشات المعتمدة على الأرشيف) */
  imports: number;
}
export interface Notice {
  type: "success" | "warning" | "error";
  text: string;
  code?: string;
}
export interface Settings {
  blur: boolean;
  custom: CustomTerm[];
  ignore: string[];
  /** تعلّم المحلل من قرارات المراجعة */
  learn: boolean;
  /** ما يكتبه المستخدم عن نفسه في نموذج X */
  contact: { email: string; name: string };
}
export interface XStatus {
  configured: boolean;
  source: "env" | "user" | null;
  serverToken: boolean;
  callbackUrl: string;
  account: { id: string; handle: string; name: string; avatar: string; since: number } | null;
  expiresAt: number | null;
  needsReconnect: boolean;
}
export interface ReportDraft {
  categoryId: string;
  variantId: string;
  handle: string;
  details: Record<string, string>;
  /** تغريدات البلاغ الواحد (1..1000)؛ تُقسَّم تلقائياً على دفعات بحد نموذج X */
  perReport: number;
}

export interface State {
  tab: Tab;
  posts: Post[];
  profile: Profile | null;
  cursors: Cursors;
  selected: Set<string>;
  filters: Filters;
  job: Job | null;
  notice: Notice | null;
  analysis: Map<string, Analysis>;
  analyzing: { done: number; total: number } | null;
  analysisError: string | null;
  decisions: Map<string, Decision>;
  reviews: Map<string, AiReview>;
  cases: CaseFile[];
  log: LogEntry[];
  settings: Settings;
  draft: ReportDraft;
  x: XStatus | null;
  /** الحساب المفتوح في متصفح المستخدم كما أبلغت عنه الإضافة أو كتبه المستخدم */
  xBrowser: { handle: string; at: number; by: "extension" | "manual" } | null;
  extension: string | null;
  /** طابور الإضافة، وnull إذا كانت غير مثبتة أو أقدم من 2.1 */
  jobs: ReportJob[] | null;
  sessionExpired: boolean;
  storageFailed: boolean;
  sync: SyncStatus;
}

const LOG_KEY = "xrd.reportLog.v1";
const BLUR_KEY = "xrd.blur.v1";
const SETTINGS_KEY = "xrd.settings.v2";
const XBROWSER_KEY = "xrd.xBrowser.v1";
const DRAFT_KEY = "xrd.draft.v1";
function read<T>(key: string, fallback: T): T {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    set({ storageFailed: true });
  }
}

const log = read<LogEntry[]>(LOG_KEY, []);
const hashTab = () => TABS.find((t) => `#${t}` === location.hash) ?? "posts";

let state: State = {
  tab: hashTab(),
  posts: [],
  profile: null,
  cursors: {},
  selected: new Set(),
  filters: DEFAULT_FILTERS,
  job: null,
  notice: null,
  analysis: new Map(),
  analyzing: null,
  analysisError: null,
  decisions: new Map(),
  reviews: new Map(),
  cases: [],
  log: Array.isArray(log) ? log : [],
  settings: { blur: read(BLUR_KEY, true), custom: [], ignore: [], learn: true, contact: { email: "", name: "" }, ...read<Partial<Settings>>(SETTINGS_KEY, {}) },
  draft: { categoryId: "", variantId: "", handle: "", details: {}, perReport: 5, ...read<Partial<ReportDraft>>(DRAFT_KEY, {}) },
  x: null,
  xBrowser: read(XBROWSER_KEY, null),
  extension: null,
  jobs: null,
  sessionExpired: false,
  storageFailed: false,
  sync: { available: null, rev: 0, updatedAt: null, pushing: false, imports: 0 },
};
const listeners = new Set<() => void>();

export const get = () => state;

/** خطاف يسجّله نظام المزامنة ليرفع التعديلات إلى الخادم (تجنباً لدورة استيراد). */
let mutateHook: (() => void) | null = null;
export const setMutateHook = (fn: (() => void) | null) => {
  mutateHook = fn;
};

const SYNCED_KEYS = ["log", "settings", "xBrowser", "draft", "filters", "decisions", "reviews", "cases"] as const;

export function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  const next = typeof patch === "function" ? patch(state) : patch;
  const prev = state;
  state = { ...state, ...next };
  if (state.log !== prev.log) write(LOG_KEY, state.log);
  if (state.settings !== prev.settings) write(SETTINGS_KEY, state.settings);
  if (state.xBrowser !== prev.xBrowser) write(XBROWSER_KEY, state.xBrowser);
  if (state.draft !== prev.draft) write(DRAFT_KEY, state.draft);
  for (const l of listeners) l();
  if (SYNCED_KEYS.some((k) => state[k] !== prev[k])) mutateHook?.();
}
export function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(state));
}

export function go(tab: Tab) {
  if (location.hash !== `#${tab}`) location.hash = tab;
  set({ tab });
  scrollTo({ top: 0 });
}
addEventListener("hashchange", () => set({ tab: hashTab() }));
