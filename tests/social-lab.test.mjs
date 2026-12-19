import { test } from "node:test";
import assert from "node:assert/strict";
import { bestVsWeak, goalSummary, igStandouts, ourReels, parseIgHandle } from "../src/social/lab.js";

const now = new Date("2026-12-19T12:00:00Z");
const row = (id, day, views, extra = {}) => ({ media_id: id, day, kind: "REELS", posted_at: "2026-12-01T12:00:00Z", caption: `c${id}`, permalink: `https://www.instagram.com/reel/${id}/`, metrics: { views, shares: views / 100, saved: views / 50, reels_skip_rate: 40, ig_reels_avg_watch_time: 9000, ...extra } });

test("ourReels keeps the latest day per reel and sorts by views", () => {
  const r = ourReels([row("a", "2026-12-17", 100), row("a", "2026-12-18", 200), row("b", "2026-12-18", 150), { ...row("c", "2026-12-18", 999), kind: "CAROUSEL_ALBUM" }], now);
  assert.deepEqual(r.map((x) => [x.media_id, x.views]), [["a", 200], ["b", 150]]);
  assert.equal(r[0].sharesK, 10);
  assert.equal(r[0].watch, 9);
});

test("goalSummary counts the steps", () => {
  const g = goalSummary(ourReels([row("a", "2026-12-18", 120000), row("b", "2026-12-18", 5000)], now));
  assert.equal(g.best.views, 120000);
  assert.deepEqual(g.steps.map((s) => s.reels), [1, 1, 0, 0]);
  assert.equal(g.share, 0.12);
});

test("bestVsWeak needs 8 reels and compares quarters", () => {
  assert.equal(bestVsWeak(ourReels([row("a", "2026-12-18", 1)], now)), null);
  const rows = Array.from({ length: 8 }, (_, i) => row(String(i), "2026-12-18", (i + 1) * 1000, { reels_skip_rate: 60 - i * 5 }));
  const c = bestVsWeak(ourReels(rows, now));
  assert.equal(c.size, 2);
  const skip = c.rows.find((r) => r.key === "skip");
  assert.ok(skip.top < skip.low);
});

test("igStandouts compares likes with the account's usual", () => {
  const channels = [{ id: "k", platform: "instagram" }, { id: "y", platform: "youtube" }];
  const videos = Array.from({ length: 6 }, (_, i) => ({ video_id: `v${i}`, competitor_id: "k", title: `t${i}`, published_at: "2026-12-10T10:00:00Z" }));
  const days = videos.map((v, i) => ({ video_id: v.video_id, day: "2026-12-19", likes: i === 5 ? 10000 : 1000, comments: 1 }));
  const top = igStandouts(channels, videos, days, { now });
  assert.deepEqual(top.map((t) => t.video_id), ["v5"]);
  assert.equal(top[0].factor, 10);
});

test("parseIgHandle", () => {
  assert.equal(parseIgHandle("@PiloteAutrement"), "@piloteautrement");
  assert.equal(parseIgHandle("https://www.instagram.com/finalbrief/"), "@finalbrief");
  assert.equal(parseIgHandle("a b"), null);
});
