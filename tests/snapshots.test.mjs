// Reel curves after posting (Statistik, 10.12.2026)
import test from "node:test";
import assert from "node:assert/strict";
import { MAX_CURVES, at, curvesCard, curvesSvg, reelCurves } from "../src/social/snapshots.js";

const snap = (id, h, views, extra = {}) => ({ media_id: id, account_id: "a", slot_h: h, kind: "REELS", posted_at: `2026-12-0${id.length % 9 + 1}T12:00:00Z`, caption: `Reel ${id}\nmore`, metrics: { views, ...extra } });

test("reelCurves: one curve per reel, newest first, only reels", () => {
  const c = reelCurves([snap("1", 0, 5), snap("1", 1, 80), snap("22", 0, 9), { ...snap("333", 0, 1), kind: "FEED" }]);
  assert.deepEqual(c.map((x) => x.media_id), ["22", "1"]);
  assert.equal(c[1].caption, "Reel 1");
  assert.equal(at(c[1], 1), 80);
  assert.equal(at(c[1], 3), null);
});

test("curvesSvg: at most five reels, missing snapshots leave gaps, nothing without numbers", () => {
  const many = Array.from({ length: 7 }, (_, i) => snap("9".repeat(i + 1), 0, 10 + i)).concat(Array.from({ length: 7 }, (_, i) => snap("9".repeat(i + 1), 1, 100 + i)));
  const svg = curvesSvg(reelCurves(many), "x");
  assert.equal((svg.match(/class="series /g) ?? []).length, MAX_CURVES);
  assert.equal(curvesSvg([], "x"), "");
  assert.match(svg, /48 h/);
});

test("curvesCard: table compares 1, 3, 24, 48 h and the share still watching after 3 s", () => {
  const html = curvesCard(reelCurves([snap("1", 1, 120), snap("1", 3, 400), snap("1", 24, 1500, { reels_skip_rate: 40 })]));
  assert.match(html, /<td>120<\/td><td>400<\/td><td>1(’|'|&#39;)?500<\/td><td>–<\/td><td>60 %<\/td>/);
  assert.equal(curvesCard([]), "");
});
