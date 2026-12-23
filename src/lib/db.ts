import type { AiReview, CaseFile, Decision, Post, Profile, ProfileRecord } from "./types";

const NAME = "xrd-v2";
const LEGACY = "xrd-archive";
export type StoreName = "profiles" | "posts" | "cases" | "decisions" | "reviews" | "meta";
type PostRecord = Post & { ownerKey: string };
export const LOOSE = "";

const done = (tx: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error("IndexedDB"));
  });
const result = <T>(req: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

let opening: Promise<IDBDatabase> | null = null;
export function open(): Promise<IDBDatabase> {
  opening ??= (async () => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore("profiles", { keyPath: "key" });
      db.createObjectStore("posts", { keyPath: ["ownerKey", "id"] }).createIndex("owner", "ownerKey");
      for (const s of ["cases", "decisions", "reviews"]) db.createObjectStore(s, { keyPath: "id" });
      db.createObjectStore("meta", { keyPath: "key" });
    };
    const db = await result(req);
    db.onversionchange = () => db.close();
    await migrateLegacy(db);
    return db;
  })();
  opening.catch(() => (opening = null));
  return opening;
}

/** ينقل أرشيف الإصدار الأول مرة واحدة، ويترك القاعدة القديمة كما هي نسخةً احتياطية. */
async function migrateLegacy(db: IDBDatabase) {
  if (await result(db.transaction("meta").objectStore("meta").get("migrated"))) return;
  let records: { key: string; savedAt: number; profile: Profile; tweets: Post[] }[] = [];
  const known = indexedDB.databases ? (await indexedDB.databases()).some((d) => d.name === LEGACY) : true;
  if (known) {
    const req = indexedDB.open(LEGACY);
    let created = false;
    req.onupgradeneeded = () => (created = true);
    const old = await result(req);
    if (old.objectStoreNames.contains("accounts")) records = await result(old.transaction("accounts").objectStore("accounts").getAll());
    old.close();
    if (created) indexedDB.deleteDatabase(LEGACY);
  }
  const tx = db.transaction(["profiles", "posts", "meta"], "readwrite");
  for (const r of records) {
    if (!r?.key || !r.profile || !Array.isArray(r.tweets)) continue;
    tx.objectStore("profiles").put({ key: r.key, profile: r.profile, savedAt: r.savedAt, cursors: {}, count: r.tweets.length } satisfies ProfileRecord);
    for (const p of r.tweets) if (p?.id) tx.objectStore("posts").put({ ...p, ownerKey: r.key, firstSeen: p.firstSeen ?? r.savedAt, lastSeen: p.lastSeen ?? r.savedAt });
  }
  tx.objectStore("meta").put({ key: "migrated", value: Date.now() });
  await done(tx);
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  return result((await open()).transaction(store).objectStore(store).getAll());
}
export async function putAll(store: Exclude<StoreName, "posts">, values: object[]): Promise<void> {
  if (!values.length) return;
  const tx = (await open()).transaction(store, "readwrite");
  for (const v of values) tx.objectStore(store).put(v);
  await done(tx);
}
export async function remove(store: Exclude<StoreName, "posts">, id: string): Promise<void> {
  const tx = (await open()).transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await done(tx);
}
export async function getMeta<T>(key: string): Promise<T | undefined> {
  return (await result((await open()).transaction("meta").objectStore("meta").get(key)))?.value;
}
export const setMeta = (key: string, value: unknown) => putAll("meta", [{ key, value }]);

const strip = ({ ownerKey: _, ...p }: PostRecord): Post => p;
export async function getPosts(ownerKey: string): Promise<Post[]> {
  const rows: PostRecord[] = await result((await open()).transaction("posts").objectStore("posts").index("owner").getAll(ownerKey));
  return rows.map(strip);
}
export async function countPosts(ownerKey: string): Promise<number> {
  return result((await open()).transaction("posts").objectStore("posts").index("owner").count(ownerKey));
}
/** يحفظ المنشورات المتغيرة وسجل الحساب في معاملة واحدة، فلا يسبق المؤشر البيانات. */
export async function savePosts(ownerKey: string, posts: Post[], profile?: ProfileRecord): Promise<void> {
  if (!posts.length && !profile) return;
  const tx = (await open()).transaction(["posts", "profiles"], "readwrite");
  for (const p of posts) tx.objectStore("posts").put({ ...p, ownerKey });
  if (profile) tx.objectStore("profiles").put(profile);
  await done(tx);
}
export async function removeAccount(ownerKey: string): Promise<void> {
  const tx = (await open()).transaction(["posts", "profiles"], "readwrite");
  tx.objectStore("profiles").delete(ownerKey);
  const cursor = tx.objectStore("posts").index("owner").openKeyCursor(ownerKey);
  cursor.onsuccess = () => {
    const c = cursor.result;
    if (!c) return;
    tx.objectStore("posts").delete(c.primaryKey);
    c.continue();
  };
  await done(tx);
}

export interface Backup {
  app: "x-report-desk";
  version: 2;
  exportedAt: string;
  profiles: ProfileRecord[];
  posts: PostRecord[];
  cases: CaseFile[];
  decisions: Decision[];
  reviews: AiReview[];
}
export async function exportAll(): Promise<Backup> {
  const [profiles, posts, cases, decisions, reviews] = await Promise.all([
    getAll<ProfileRecord>("profiles"),
    getAll<PostRecord>("posts"),
    getAll<CaseFile>("cases"),
    getAll<Decision>("decisions"),
    getAll<AiReview>("reviews"),
  ]);
  return { app: "x-report-desk", version: 2, exportedAt: new Date().toISOString(), profiles, posts, cases, decisions, reviews };
}
export async function importAll(b: Backup): Promise<void> {
  const tx = (await open()).transaction(["profiles", "posts", "cases", "decisions", "reviews"], "readwrite");
  for (const store of ["profiles", "posts", "cases", "decisions", "reviews"] as const) for (const row of Array.isArray(b[store]) ? b[store] : []) tx.objectStore(store).put(row);
  await done(tx);
}
