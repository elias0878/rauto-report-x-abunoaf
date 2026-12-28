import type { CustomTerm } from "../analyzer/engine";
import type { AiReview, CaseFile, Decision, LogEntry } from "./types";
import { DEFAULT_FILTERS, type Filters } from "./filters";

/** ما يُزامَن داخل حساب الأداة على الخادم: الإعدادات والتعديلات والمسودة والسجل والقرارات والمراجعات والقضايا. */
export interface SyncPayload {
  settings: {
    blur: boolean;
    custom: CustomTerm[];
    ignore: string[];
    learn: boolean;
    contact: { email: string; name: string };
  };
  draft: {
    categoryId: string;
    variantId: string;
    handle: string;
    details: Record<string, string>;
    perReport: number;
  };
  filters: Filters;
  log: LogEntry[];
  decisions: Decision[];
  reviews: AiReview[];
  cases: CaseFile[];
  xBrowser: { handle: string; at: number; by: "extension" | "manual" } | null;
}

const byIdAt = <T extends { id: string; at?: number; updatedAt?: number }>(a: T[]): Map<string, T> => {
  const m = new Map<string, T>();
  for (const item of a ?? []) if (item?.id) m.set(item.id, item);
  return m;
};


const isDefault = (f?: Filters) =>
  !!f &&
  (Object.keys(DEFAULT_FILTERS) as (keyof Filters)[]).every((k) => {
    const a = f[k];
    const b = DEFAULT_FILTERS[k];
    return Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b;
  });

/**
 * دمج نسختين من بيانات الحساب: المحلي يكسب في الحقول البسيطة،
 * والقوائم تتوحد بالمعرّف والأحدث زمنياً يكسب عند التعارض،
 * فلا يضيع تعديل أي جهاز.
 */
export function mergePayloads(server: SyncPayload | null, local: SyncPayload): SyncPayload {
  if (!server) return local;
  const s = server.settings ?? ({} as SyncPayload["settings"]);
  const l = local.settings;
  const customKeys = new Set<string>();
  const custom = [...(s.custom ?? []), ...(l.custom ?? [])].filter((t) => {
    const k = `${t.category}:${t.term}`;
    if (customKeys.has(k)) return false;
    customKeys.add(k);
    return true;
  });
  // القيم الافتراضية المحلية لا تغلب قيمة مختلفة محفوظة على الخادم (جهاز جديد لم يمسّها)
  const settings: SyncPayload["settings"] = {
    blur: l.blur === true && s.blur === false ? false : l.blur,
    custom,
    ignore: [...new Set([...(s.ignore ?? []), ...(l.ignore ?? [])])],
    learn: l.learn === true && s.learn === false ? false : l.learn,
    contact: {
      email: l.contact?.email || s.contact?.email || "",
      name: l.contact?.name || s.contact?.name || "",
    },
  };

  const sd = server.draft ?? ({} as SyncPayload["draft"]);
  const ld = local.draft;
  const draft: SyncPayload["draft"] = {
    categoryId: ld.categoryId || sd.categoryId || "",
    variantId: ld.variantId || sd.variantId || "",
    handle: ld.handle || sd.handle || "",
    details: { ...(sd.details ?? {}), ...(ld.details ?? {}) },
    perReport: ld.perReport && ld.perReport !== 5 ? ld.perReport : (sd.perReport ?? ld.perReport ?? 5),
  };

  const logMap = byIdAt<LogEntry>([...((server.log ?? []) as LogEntry[]), ...local.log]);
  const log = [...logMap.values()].sort((a, b) => (b.date ?? 0) - (a.date ?? 0));

  const mergeTimed = <T extends { id: string; at?: number; updatedAt?: number }>(srv: T[], loc: T[]): T[] => {
    const m = byIdAt<T>(srv);
    for (const item of loc ?? []) {
      const prev = m.get(item.id);
      const t = (x?: T) => x?.at ?? x?.updatedAt ?? 0;
      if (!prev || t(item) >= t(prev)) m.set(item.id, item);
    }
    return [...m.values()];
  };

  const xb = [server.xBrowser, local.xBrowser].filter(Boolean) as SyncPayload["xBrowser"][];
  const xBrowser = xb.length ? xb.reduce((a, b) => ((b?.at ?? 0) >= (a?.at ?? 0) ? b : a)) : null;

  return {
    settings,
    draft,
    filters: (isDefault(local.filters) && server.filters ? server.filters : { ...server.filters, ...local.filters }),
    log,
    decisions: mergeTimed(server.decisions ?? [], local.decisions),
    reviews: mergeTimed(server.reviews ?? [], local.reviews),
    cases: mergeTimed(server.cases ?? [], local.cases),
    xBrowser,
  };
}
