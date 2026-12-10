// Deno tests for the snapshots per post (0, 1, 2, 3, 6, 12, 24, 48 h, then daily): npm run test:functions
import { assertEquals } from "jsr:@std/assert@1";
import { collectSnapshots, dueSlot, type SnapshotRow, type SnapshotStore } from "./snapshots.ts";

Deno.test("dueSlot: the latest slot reached, once, missed ones skipped", () => {
  const none = new Set<number>();
  assertEquals(dueSlot(0, none), 0);
  assertEquals(dueSlot(14, none), 0);
  assertEquals(dueSlot(59, new Set([0])), null);
  assertEquals(dueSlot(61, new Set([0])), 1);
  assertEquals(dueSlot(4 * 60, new Set([0, 1, 2, 3])), null);   // 4 h: 3 h done, 6 h not yet
  assertEquals(dueSlot(7 * 60, new Set([0])), 6);                 // 1, 2, 3 h missed: only 6 h
  assertEquals(dueSlot(50 * 60, new Set([0, 24])), 48);
  assertEquals(dueSlot(71 * 60, new Set([48])), null);
  assertEquals(dueSlot(73 * 60, new Set([48])), 72);              // then daily
  assertEquals(dueSlot(5 * 24 * 60 + 30, new Set([72, 96])), 120);
  assertEquals(dueSlot(31 * 24 * 60, none), null);               // after 30 days: done
  assertEquals(dueSlot(-5, none), null);
});

const NOW = new Date("2026-12-10T15:07:00Z");

Deno.test("collectSnapshots: saves the due slot of fresh posts with the real age", async () => {
  const saved: SnapshotRow[] = [];
  const store: SnapshotStore = {
    async accounts() { return [
      { id: "acc1", platform: "instagram", remote_id: "IG1", handle: "leesidelab", active: true },
      { id: "yt", platform: "youtube", remote_id: "UC1", handle: "zeitkacheln", active: true },
    ]; },
    async token() { return "TOKEN"; },
    async snapshotSlots(ids) { assertEquals(ids, ["111111", "222222"]); return new Map([["222222", new Set([0, 1, 2])]]); },
    async saveSnapshots(rows) { saved.push(...rows); },
  };
  const calls: string[] = [];
  const fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v\d+\.\d+\//, "");
    calls.push(path);
    const body = path === "IG1/media" ? { data: [
      { id: "111111", media_type: "VIDEO", media_product_type: "REELS", timestamp: "2026-12-10T12:00:00+0000", caption: "Reel", like_count: 4, comments_count: 1 },
      { id: "222222", media_type: "VIDEO", media_product_type: "REELS", timestamp: "2026-12-10T12:40:00+0000", caption: "Other" }, // 2 h 27 min, slot 2 done
      { id: "333333", media_type: "IMAGE", media_product_type: "FEED", timestamp: "2026-10-01T12:00:00+0000" },                  // too old
    ] } : path === "111111/insights" ? { data: [{ name: "views", values: [{ value: 900 }] }, { name: "reels_skip_rate", values: [{ value: 41.5 }] }] }
      : { error: { message: `no mock ${path}` } };
    return new Response(JSON.stringify(body), { status: (body as { error?: unknown }).error ? 400 : 200 });
  }) as typeof globalThis.fetch;
  const res = await collectSnapshots({ store, fetch, now: () => NOW });
  assertEquals(res, [{ account: "leesidelab", status: "ok", saved: 1 }]);
  assertEquals(saved.length, 1);
  assertEquals({ id: saved[0].media_id, slot: saved[0].slot_h, age: saved[0].age_min, kind: saved[0].kind }, { id: "111111", slot: 3, age: 187, kind: "REELS" });
  assertEquals(saved[0].metrics, { likes: 4, comments: 1, views: 900, reels_skip_rate: 41.5 });
  assertEquals(calls.includes("222222/insights"), false);
});
