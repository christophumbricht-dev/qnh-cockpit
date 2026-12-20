import { test } from "node:test";
import assert from "node:assert/strict";
import { bestVsWeak, commentTargets, followerPulse, goalSummary, igStandouts, ourReels, parseIgHandle, yesterdaysReels } from "../src/social/lab.js";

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

test("commentTargets: newest post per account, big accounts first, at most 3 a day, nothing twice", () => {
  const channels = [["a", 100], ["b", 900], ["c", null], ["d", 500], ["e", 50]].map(([id, subscribers]) => ({ id, handle: `@${id}`, subscribers }));
  const v = (video_id, competitor_id, published_at) => ({ video_id, competitor_id, title: video_id, published_at, permalink: `https://www.instagram.com/reel/${video_id}/` });
  const videos = [v("a1", "a", "2026-12-19T08:00:00Z"), v("b1", "b", "2026-12-18T20:00:00Z"), v("b2", "b", "2026-12-19T10:00:00Z"), v("c1", "c", "2026-12-19T09:00:00Z"),
    v("d1", "d", "2026-12-17T11:00:00Z"), v("e1", "e", "2026-12-19T07:00:00Z")];   // d1 is older than 48 h
  const ids = (log) => commentTargets({ channels, videos, log }, { now }).list.map((x) => x.video_id);
  assert.deepEqual(ids([]), ["b2", "a1", "e1"]);
  assert.deepEqual(ids(null), ["b2", "a1", "e1"]);                                                       // table missing: list without ticks
  assert.deepEqual(ids([{ video_id: "b2", status: "done", created_at: "2026-12-19T11:00:00Z" }]), ["b1", "a1"]);      // one done today: two left
  assert.deepEqual(ids([{ video_id: "b2", status: "skipped", created_at: "2026-12-19T11:00:00Z" }]), ["b1", "a1", "e1"]);
  const done = ["x", "y", "z"].map((video_id) => ({ video_id, status: "done", created_at: "2026-12-18T23:30:00Z" }));   // already 19.12. in Zurich
  const r = commentTargets({ channels, videos, log: done }, { now });
  assert.deepEqual([r.list.length, r.doneToday, r.done30], [0, 3, 3]);
  assert.deepEqual(commentTargets().list, []);
});

test("yesterdaysReels: Swiss day, latest numbers, hook versions in one row", () => {
  const r = (media_id, day, posted_at, views, caption = "Same reel") => ({ media_id, day, posted_at, views, skip: 40, caption, permalink: "https://www.instagram.com/reel/x/" });
  const list = yesterdaysReels([
    r("A", "2026-12-18", "2026-12-18T12:00:00Z", 10), r("A", "2026-12-19", "2026-12-18T12:00:00Z", 500), r("B", "2026-12-19", "2026-12-18T12:10:00Z", 900),
    r("C", "2026-12-19", "2026-12-18T17:00:00Z", 2000, "Other\nmore"), r("D", "2026-12-19", "2026-12-18T23:30:00Z", 7, "today in Zurich"), r("E", "2026-12-19", "2026-12-17T23:30:00Z", 5, "late"),
  ], now);
  assert.deepEqual(list.map((x) => [x.title, x.views, x.versions]), [["Other", 2000, 1], ["Same reel", 900, 2], ["late", 5, 1]]);
  assert.deepEqual(yesterdaysReels(null, now), []);
});

test("followerPulse: now and the change since the day before", () => {
  assert.deepEqual(followerPulse([{ day: "2026-12-19", followers: 2212 }, { day: "2026-12-18", followers: 2197 }]), { followers: 2212, gained: 15 });
  assert.deepEqual(followerPulse([{ day: "2026-12-19", followers: 5 }]), { followers: 5, gained: null });
  assert.equal(followerPulse([]), null);
});
