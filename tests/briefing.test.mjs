import test from "node:test";
import assert from "node:assert/strict";
import { answerLine, answerPatch, current, latest, minutesLeft, openPoints, parsePoint, pointRow, toDo, wishRow } from "../src/briefing/logic.js";

const row = (id, briefing, n, extra = {}, body = {}) => ({ id, status: "pending", answer: null, decided_at: null, ...pointRow(briefing, n, { title: `Punkt ${id}`, advice: "Ja", minutes: 2, ...body }), ...extra });

test("only briefing rows are points, and only links inside the cockpit", () => {
  assert.equal(parsePoint({ body: "Satz 1" }), null);
  assert.equal(parsePoint({ body: '{"briefing":"kaputt"}' }), null);
  assert.equal(parsePoint({ body: '{"briefing":' }), null);
  assert.equal(parsePoint({ body: '{"briefing":"2026-12-22-morgen","link":"javascript:alert(1)"}' }).link, null);
  assert.equal(parsePoint(row("a", "2026-12-22-morgen", 1, {}, { link: "#studio/bern-luftraum" })).link, "#studio/bern-luftraum");
  assert.throws(() => pointRow("2026-12-22-morgen", 1, { title: "x", link: "https://example.com" }), /link/);
  assert.throws(() => pointRow("2026-12-22-morgen", 1, { title: "x" }), /advice/);
});

test("the newest briefing: evening after morning, in order, retired points gone", () => {
  const rows = [row("m", "2026-12-22-morgen", 1), row("b", "2026-12-22-abend", 2), row("a", "2026-12-22-abend", 1), row("r", "2026-12-22-abend", 3, { status: "done" })];
  const b = latest(rows);
  assert.equal(b.name, "Abendbriefing");
  assert.deepEqual(b.points.map((p) => p.id), ["a", "b"]);
  assert.equal(minutesLeft(b), 4);
  assert.equal(latest([]), null);
  assert.equal(latest([...rows, row("n", "2026-12-23-morgen", 1)]).id, "2026-12-23-morgen");
});

test("next point: put off points come last", () => {
  const b = latest([row("a", "2026-12-22-morgen", 1), row("b", "2026-12-22-morgen", 2)]);
  assert.equal(current(b, null).id, "a");
  assert.equal(current(b, null, ["a"]).id, "b");
  assert.equal(current(b, null, ["a", "b"]).id, "a");
  assert.equal(current(b, "b").id, "b");
});

test("yes, no and change stay apart; a change is never a yes", () => {
  const r = row("a", "2026-12-22-morgen", 1);
  const said = (kind, note) => parsePoint({ ...r, ...answerPatch(kind, note), decided_at: "2026-12-22T05:00:00Z" });
  assert.equal(said("yes").verdict, "yes");
  assert.equal(said("yes", "aber leiser").note, "aber leiser");
  assert.equal(said("no").verdict, "no");
  const c = said("change", " erst am Donnerstag ");
  assert.equal(c.verdict, "change");
  assert.equal(c.status, "declined");
  assert.equal(c.note, "erst am Donnerstag");
  assert.match(answerLine(c), /1\. Punkt a → ÄNDERN: erst am Donnerstag/);
  assert.throws(() => answerPatch("change", " "), /zuerst/);
});

test("work list: answered points and wishes, not the open or finished ones", () => {
  const w = { id: "w", ...wishRow("2026-12-22-morgen", "Idee: Reel über Nebel") };
  const rows = [row("a", "2026-12-22-morgen", 1), row("b", "2026-12-22-morgen", 2, { status: "approved" }), row("c", "2026-12-22-morgen", 3, { status: "done", decided_at: "x" }), w];
  assert.deepEqual(toDo(rows).map((p) => p.id), ["b", "w"]);
  assert.match(answerLine(parsePoint(w)), /WUNSCH: Idee: Reel über Nebel/);
  assert.equal(openPoints(latest(rows)).length, 1);
  assert.equal(latest(rows).wishes.length, 1);
});
