import { test } from "node:test";
import assert from "node:assert/strict";
import { fliessband, panelNote, prognose, prognosePoints, stationsOf } from "../src/studio/panel.js";
import { panelMeta } from "../scripts/studio-lib.mjs";

const T = "2026-12-25";
const it = (id, status, day, extra = {}) => ({ id, status, day, channel: "leesidelab/instagram", title: id, ...extra });

test("stations: done before, here now, to come after", () => {
  assert.deepEqual(stationsOf("idea_ok", "2027-01-30", T), ["ok", "now", "wait", "wait", "wait"]);
  assert.deepEqual(stationsOf("work", "2027-01-30", T), ["ok", "ok", "ok", "warn", "wait"]);
  assert.deepEqual(stationsOf("approved", "2026-12-30", T), ["ok", "ok", "ok", "ok", "now"]);
  // review1 three days before the air date is late (Video step due 7 days before)
  assert.deepEqual(stationsOf("review1", "2026-12-28", T), ["ok", "ok", "ok", "bad", "wait"]);
});

test("fliessband: next 14 days, late first, approved only counted", () => {
  const items = [
    it("a", "review2", "2027-01-05"), it("b", "review1", "2026-12-28"), it("c", "approved", "2026-12-27"),
    it("d", "dropped", "2026-12-29"), it("e", "idea", "2027-01-20"), it("f", "draft", "2026-12-24"),
    it("g", "review1", "2026-12-30", { channel: "airspaceunfolded/youtube" }),
  ];
  const fb = fliessband(items, T);
  assert.deepEqual(fb.rows.map((r) => r.item.id), ["b", "a"]);
  assert.equal(fb.late, 1);
  assert.equal(fb.ready, 1);
  assert.equal(fb.running, 2);
  assert.equal(fliessband(items, T, { max: 1 }).more, 1);
});

test("panel note: own mean or the mean of the parts", () => {
  assert.equal(panelNote({ panel: { mittel: 7.8 } }), 7.8);
  assert.equal(panelNote({ panel: { thema: 7, hook: 8 } }), 7.5);
  assert.equal(panelNote({}), null);
  assert.equal(panelNote(null), null);
});

test("prognose: no correlation below 6 reels, outliers off the line", () => {
  assert.equal(prognose([{ note: 7, hold: 50 }]).rho, null);
  const pts = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5].map((note, i) => ({ id: String(i), note, hold: 30 + (note - 5) * 10 }));
  pts.push({ id: "x", note: 5.5, hold: 80 });
  const r = prognose(pts);
  assert.equal(r.n, 9);
  assert.ok(r.rho > 0.4);
  assert.equal(r.points.find((p) => p.id === "x").outlier, "over");
  assert.equal(r.points.filter((p) => p.outlier).length, 1);
});

test("prognose points: only Leeside reels 7 days after airing with note and numbers", () => {
  const items = [
    it("a", "approved", "2026-12-10", { social_post_id: "p1" }),
    it("b", "approved", "2026-12-22", { social_post_id: "p2" }),
    it("c", "approved", "2026-12-10", { social_post_id: "p3" }),
    it("d", "approved", "2026-12-10"),
  ];
  const meta = { a: { panel: { mittel: 7 } }, b: { panel: { mittel: 8 } }, c: {}, d: { panel: { mittel: 6 } } };
  const stats = new Map([["p1", { skip: 38.6 }], ["p2", { skip: 40 }], ["p3", { skip: 30 }]]);
  assert.deepEqual(prognosePoints(items, (i) => meta[i.id], stats, T), [{ id: "a", title: "a", day: "2026-12-10", note: 7, hold: 61.4 }]);
});

test("panel meta from the CLI: notes 1 to 10, comma allowed, mean filled in", () => {
  assert.deepEqual(panelMeta({ thema: "7,7", hook: "8", ende: "8", teilen: "7,7", runde: "R6" }), { thema: 7.7, hook: 8, ende: 8, teilen: 7.7, mittel: 7.9, runde: "R6" });
  assert.deepEqual(panelMeta({ mittel: "6,9" }), { mittel: 6.9 });
  assert.throws(() => panelMeta({ hook: "12" }), /1 bis 10/);
  assert.throws(() => panelMeta({}), /Mindestens eine Note/);
});
