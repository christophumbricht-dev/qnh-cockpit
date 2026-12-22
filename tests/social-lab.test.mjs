import { test } from "node:test";
import assert from "node:assert/strict";
import { HOME, bestVsWeak, kindsOf, ofChannel, watchedBy, commentTargets, followerPulse, goalSummary, igStandouts, ourReels, parseIgHandle, yesterdaysReels, channelReels, ourWeek, outliers } from "../src/social/lab.js";
import { followerSvg, momentumSvg } from "../src/social/lab-charts.js";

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

test("channelReels: 10 times the usual is a hit, small counts and hidden likes do not fool it", () => {
  const now = "2026-12-20T12:00:00Z";
  const videos = Array.from({ length: 7 }, (_, i) => ({ video_id: `v${i}`, competitor_id: "c", title: `T${i}`, published_at: `2026-12-${String(10 + i).padStart(2, "0")}T12:00:00Z` }));
  const days = videos.map((v, i) => ({ video_id: v.video_id, day: "2026-12-20", likes: i === 6 ? 2000 : 100, comments: i === 5 ? 40 : i === 4 ? 25 : 2 }));
  days.push({ video_id: "v6", day: "2026-12-18", likes: 1000, comments: 1 });
  const { usual, posts } = channelReels("c", videos, days, now);
  assert.deepEqual(usual, { likes: 100, comments: 2 });
  assert.deepEqual(posts.filter((p) => p.hit).map((p) => [p.video_id, p.byLikes, p.byComments]), [["v5", false, true], ["v6", true, false]]);
  assert.equal(posts[6].perDay, 500);
  const hidden = channelReels("c", videos, days.map((d) => ({ ...d, likes: null })), now);
  assert.equal(hidden.usual.likes, null);
  assert.deepEqual(hidden.posts.filter((p) => p.hit).map((p) => p.video_id), ["v5"]);
  const list = outliers([{ id: "c", platform: "instagram", handle: "@c" }], videos, days, { now, days: 4.5 });
  assert.deepEqual(list.map((p) => [p.handle, p.video_id]), [["@c", "v6"]]);
});
test("ourWeek: hook versions count once, against the usual views", () => {
  const r = (media_id, caption, views, age) => ({ media_id, caption, views, age });
  const w = ourWeek([r("a", "Wake\nx", 900, 2), r("b", "Wake\nx", 3000, 2), r("c", "Old", 1000, 10), r("d", "Old2", 1000, 12)]);
  assert.deepEqual([w.usual, w.list.map((x) => [x.media_id, x.factor])], [1000, [["b", 3]]]);
});
test("charts: followers need two days, the tooltip is escaped, hits are filled", () => {
  assert.equal(followerSvg([{ day: "2026-12-20", followers: 5 }]), "");
  assert.match(followerSvg([{ day: "2026-12-20", followers: 1000 }, { day: "2026-12-21", followers: 1250 }], "@c"), /\(\+250\)/);
  const svg = momentumSvg([{ title: "<b>", published_at: "2026-12-01T00:00:00Z", score: 1, hit: false }, { title: "x", published_at: "2026-12-02T00:00:00Z", score: 20, hit: true }], "@c");
  assert.ok(svg.includes("&lt;b&gt;") && !svg.includes("<b>") && svg.includes("lab-dot on") && !/NaN/.test(svg));
});

test("every channel has its own posts, watched accounts and notes", () => {
  const list = [{ id: 1, platform: "instagram" }, { id: 2, platform: "youtube" }, { id: 3, platform: "instagram", channels: ["downwind/instagram"] }, { id: 4, platform: "instagram", channels: [HOME, "downwind/instagram"] }];
  assert.deepEqual(watchedBy(list, HOME).map((c) => c.id), [1, 4]);
  assert.deepEqual(watchedBy(list, "downwind/instagram").map((c) => c.id), [3, 4]);
  assert.deepEqual(watchedBy(list, "leesidelab/youtube"), []);
  assert.deepEqual(ofChannel([{ w: 1 }, { w: 2, channel: HOME }, { w: 3, channel: "downwind/instagram" }], HOME).map((r) => r.w), [1, 2]);   // without the column: Leeside
  assert.deepEqual(kindsOf([{ media_id: "a", kind: "SHORT" }, { media_id: "a", kind: "SHORT" }, { media_id: "b", kind: "VIDEO" }, { media_id: "c", kind: "STORY" }]), [{ kind: "VIDEO", count: 1 }, { kind: "SHORT", count: 1 }]);
});

test("YouTube: the watch time comes later than the views and is taken from the day before", () => {
  const at = { media_id: "y", kind: "VIDEO", posted_at: "2026-12-01T10:00:00Z" };
  const rows = [{ ...at, day: "2026-12-18", metrics: { views: 120, avg_view_pct: null } }, { ...at, day: "2026-12-17", metrics: { views: 100, avg_view_pct: 41.5, avg_view_duration: 60 } }];
  for (const list of [rows, [...rows].reverse()]) {
    const [v] = ourReels(list, now, "VIDEO");
    assert.deepEqual([v.views, v.pct, v.watch, v.skip], [120, 41.5, 60, null]);
  }
  assert.equal(ourReels(rows, now).length, 0);
});

import { parseBorrow, borrowWeeks } from "../src/social/lab.js";
test("parseBorrow reads the competitor line of a pitch", () => {
  const p = parseBorrow("Idea text\nKonkurrenz Aufbau: @piloteautrement · 12.8.2026 · Why do pilots land so hard? · https://www.instagram.com/reel/X1/");
  assert.deepEqual(p, { kind: "Aufbau", handle: "@piloteautrement", date: "12.8.2026", title: "Why do pilots land so hard?", url: "https://www.instagram.com/reel/X1/" });
  assert.equal(parseBorrow("no line"), null);
  assert.equal(parseBorrow("Konkurrenz Inhalt: @x.y").handle, "@x.y");
});
test("borrowWeeks fills three weeks and marks missing kinds", () => {
  const items = [
    { id: "a", channel: "leesidelab/instagram", day: "2026-12-23", status: "idea", title: "A", pitch: "Konkurrenz Inhalt: @a · T" },
    { id: "b", channel: "leesidelab/instagram", day: "2027-01-05", status: "dropped", title: "B", pitch: "Konkurrenz Aufbau: @b" },
    { id: "c", channel: "app/instagram", day: "2026-12-29", status: "idea", title: "C", pitch: "Konkurrenz Aufbau: @c" },
  ];
  const w = borrowWeeks(items, "leesidelab/instagram", new Date(2026, 11, 22, 12));
  assert.deepEqual(w.map((x) => x.start), ["2026-12-21", "2026-12-28", "2027-01-04"]);
  assert.deepEqual(w[0].rows.map((r) => [r.kind, r.item?.id ?? null]), [["Aufbau", null], ["Inhalt", "a"]]);
  assert.ok(w[1].rows.every((r) => !r.item) && w[2].rows.every((r) => !r.item));
});
