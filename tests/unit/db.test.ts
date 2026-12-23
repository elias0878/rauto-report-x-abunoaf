import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import * as db from "../../src/lib/db";
import type { ProfileRecord } from "../../src/lib/types";
import { post } from "./helper";

const legacy = () =>
  new Promise<void>((resolve) => {
    const req = indexedDB.open("xrd-archive", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("accounts", { keyPath: "key" });
    req.onsuccess = () => {
      const tx = req.result.transaction("accounts", "readwrite");
      tx.objectStore("accounts").put({ key: "old", savedAt: 50, profile: { handle: "Old", name: "قديم" }, tweets: [post({ id: "1" }), post({ id: "2" })] });
      tx.oncomplete = () => {
        req.result.close();
        resolve();
      };
    };
  });

describe("قاعدة البيانات", () => {
  it("تنقل أرشيف الإصدار الأول وتُبقي نسخته", async () => {
    await legacy();
    const profiles = await db.getAll<ProfileRecord>("profiles");
    expect(profiles[0]).toMatchObject({ key: "old", count: 2 });
    expect((await db.getPosts("old")).map((p) => p.id)).toEqual(["1", "2"]);
    expect((await db.getPosts("old"))[0]).toMatchObject({ firstSeen: 50 });
    expect((await indexedDB.databases()).map((d) => d.name)).toContain("xrd-archive");
  });
  it("تفصل بين الحسابات في المنشور نفسه", async () => {
    await db.savePosts("a", [post({ id: "9", likes: 1 })]);
    await db.savePosts("b", [post({ id: "9", likes: 2 })]);
    await db.removeAccount("a");
    expect(await db.getPosts("a")).toEqual([]);
    expect((await db.getPosts("b"))[0].likes).toBe(2);
  });
  it("تصدّر وتستعيد كل شيء", async () => {
    const backup = JSON.parse(JSON.stringify(await db.exportAll()));
    await db.removeAccount("old");
    expect(await db.countPosts("old")).toBe(0);
    await db.importAll(backup);
    expect(await db.countPosts("old")).toBe(2);
  });
});
