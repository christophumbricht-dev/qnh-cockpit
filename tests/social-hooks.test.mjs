// Hook tests A/B/C: the table and the verdict (src/social/hooks.js), used by the cockpit and `npm run social -- stats --json`
import test from "node:test";
import assert from "node:assert/strict";
import { HOOK_MIN_VIEWS, hookMediaIds, hookTest, hookTests, latestByMedia } from "../src/social/hooks.js";

const post = (over = {}) => ({
  id: "p1", status: "published", caption: "Carb ice at +15 °C?\n#pilot", published_at: "2026-12-20T12:00:00Z", remote_media_id: "100",
  hook_variants: [{ label: "B", path: "b.mp4", hook_seconds: 3 }, { label: "C", path: "c.mp4", hook_seconds: 2.5 }],
  hook_results: { B: { status: "published", media_id: "200" }, C: { status: "published", media_id: "300" } }, ...over,
});
const row = (id, metrics, day = "2026-12-22") => ({ media_id: id, day, metrics });
const latest = (rows) => latestByMedia(rows);

test("winner = lowest 3-second skip rate, once every version has enough views", () => {
  const t = hookTest(post(), latest([
    row("100", { views: 2400, reels_skip_rate: 42, ig_reels_avg_watch_time: 7400 }),
    row("200", { views: 800, reels_skip_rate: 35.5, ig_reels_avg_watch_time: 8150 }),
    row("300", { views: 650, reels_skip_rate: 48 }),
  ]));
  assert.equal(t.winner, "B");
  assert.match(t.verdict, /Gewinner: Hook B/);
  assert.deepEqual(t.rows.map((r) => [r.label, r.views, r.skip_rate, r.avg_watch_s]), [["A", 2400, 42, 7.4], ["B", 800, 35.5, 8.2], ["C", 650, 48, null]]);
  assert.equal(t.caption, "Carb ice at +15 °C?");
});

test("no winner below the view threshold", () => {
  const t = hookTest(post(), latest([
    row("100", { views: 2400, reels_skip_rate: 42 }), row("200", { views: HOOK_MIN_VIEWS - 1, reels_skip_rate: 20 }), row("300", { views: 900, reels_skip_rate: 30 }),
  ]));
  assert.equal(t.winner, null);
  assert.match(t.verdict, /noch zu wenig Aufrufe/);
});

test("the latest snapshot counts", () => {
  const t = hookTest(post({ hook_variants: [{ label: "B", path: "b.mp4", hook_seconds: 3 }], hook_results: { B: { status: "published", media_id: "200" } } }), latest([
    row("100", { views: 100, reels_skip_rate: 10 }, "2026-12-21"), row("100", { views: 900, reels_skip_rate: 50 }, "2026-12-23"),
    row("200", { views: 700, reels_skip_rate: 40 }, "2026-12-23"),
  ]));
  assert.equal(t.rows[0].views, 900);
  assert.equal(t.winner, "B");
});

test("trial reels without numbers from Instagram are said so", () => {
  const t = hookTest(post(), latest([row("100", { views: 2400, reels_skip_rate: 42 }), row("200", {}), row("300", {})]));
  assert.equal(t.winner, null);
  assert.match(t.verdict, /keine Zahlen/);
});

test("a refused hook shows its error and never makes a winner", () => {
  const p = post({ hook_results: { B: { status: "published", media_id: "200" }, C: { status: "failed", error: "Instagram nimmt Hook C als Trial Reel nicht an" } } });
  const t = hookTest(p, latest([row("100", { views: 2400, reels_skip_rate: 42 }), row("200", { views: 900, reels_skip_rate: 30 })]));
  assert.equal(t.winner, null);
  assert.equal(t.rows[2].status, "failed");
  assert.match(t.rows[2].error, /Trial Reel/);
  assert.match(t.verdict, /C mit Fehler/);
});

test("before publishing and while hooks are going out", () => {
  assert.match(hookTest(post({ status: "approved", remote_media_id: null, hook_results: null }), latest([])).verdict, /noch nicht veröffentlicht/);
  assert.match(hookTest(post({ hook_results: { B: { status: "processing" } } }), latest([])).verdict, /noch veröffentlicht/);
  assert.equal(hookTest(post({ hook_variants: [] }), latest([])), null);
});

test("hookTests and hookMediaIds over many posts", () => {
  const posts = [post(), post({ id: "p2", published_at: "2026-12-24T12:00:00Z", hook_results: { B: { status: "published", media_id: "201" } } }), { id: "p3", hook_variants: null }];
  assert.deepEqual(hookTests(posts, []).map((t) => t.post_id), ["p2", "p1"]);
  assert.deepEqual([...hookMediaIds(posts)].sort(), ["200", "201", "300"]);
});
