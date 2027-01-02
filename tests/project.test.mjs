import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkStatus, current, daysUntil, lastScore, nextGate, planList, scheduleState, scoreNames, timeline } from "../src/project/logic.js";

const good = {
  version: 1, updated_at: "2027-01-01T18:30:00+01:00", summary: "Stand",
  releases: [{ id: "R21", state: "next", date: "2027-01-01", title: "B" }, { id: "R20.1", state: "live", date: "2027-01-01", title: "A", notes: ["x"] }],
  links: [{ label: "Spiel", url: "https://dockside.example.dev", note: "Passwort im iPhone-Passwortspeicher" }],
  schedule: [{ date: "2027-01-18", end: "2027-01-24", title: "Testwoche" }, { date: "2027-01-17", title: "Feature-Stopp" }],
  panel: { scale: 10, rounds: [{ round: "R20", date: "2027-01-01", scores: { Grafik: 8, Gesamt: 7.5, bad: "x" } }] },
  bug_classes: [{ name: "Text hängt", open: 1, fixed: 5 }],
  budgets: [{ label: "ElevenLabs", used: 10892, limit: 40000, unit: "Credits" }],
  open: [{ title: "Stimme anhören", who: "christoph", due: "2027-01-03" }],
  extra: "ignored",
};

describe("project status", () => {
  it("accepts a good file, keeps only known fields, sorts the schedule", () => {
    const r = checkStatus(JSON.stringify(good));
    assert.deepEqual(r.errors, []);
    assert.equal(r.ok, true);
    assert.equal(r.status.extra, undefined);
    assert.deepEqual(r.status.schedule.map((s) => s.title), ["Feature-Stopp", "Testwoche"]);
    assert.deepEqual(r.status.panel.rounds[0].scores, { Grafik: 8, Gesamt: 7.5 });
    assert.deepEqual(current(r.status.releases).map((x) => x.id), ["R20.1", "R21"]);
  });

  it("refuses secrets, credentials in URLs and http links", () => {
    const r = checkStatus({ ...good, links: [{ label: "x", url: "https://u:pw@x.dev", password: "geheim" }, { label: "y", url: "http://x.dev" }] });
    assert.equal(r.ok, false);
    assert.ok(r.errors.some((e) => e.includes("links[0].password")));
    assert.equal(r.errors.filter((e) => e.includes("https://")).length, 2);
    assert.equal(r.status.links.length, 0);
    assert.equal(checkStatus({ ...good, Token: "abc" }).ok, false);
  });

  it("names broken JSON, a missing version and wrong states", () => {
    assert.match(checkStatus("{nope").errors[0], /Kein gültiges JSON/);
    const r = checkStatus({ ...good, version: 2, releases: [{ id: "R1", state: "soon" }] });
    assert.ok(r.errors.some((e) => e.startsWith("version")));
    assert.ok(r.errors.some((e) => e.includes("state muss")));
  });

  it("schedule state, days and score names", () => {
    assert.equal(scheduleState({ date: "2027-01-18", end: "2027-01-24" }, "2027-01-20"), "now");
    assert.equal(scheduleState({ date: "2027-01-17", end: "" }, "2027-01-20"), "past");
    assert.equal(scheduleState({ date: "2027-01-25", end: "" }, "2027-01-20"), "future");
    assert.equal(daysUntil("2027-01-17", "2027-01-01"), 16);
    assert.deepEqual(scoreNames([{ scores: { Grafik: 1 } }, { scores: { Gesamt: 2, Ton: 3 } }]), ["Gesamt", "Grafik", "Ton"]);
  });

  it("cleans milestones, gates and areas", () => {
    const r = checkStatus({ ...good,
      milestones: [{ date: "2027-01-18", end: "2027-01-24", title: "Testwoche", state: "planned" }, { date: "2027-01-03", end: "2027-01-01", title: "Deutsch", state: "soon" }, { title: "ohne Datum" }],
      gates: [{ id: "G3", date: null, title: "Verkauf", criteria: [{ text: "Preis", done: false }] }, { id: "G1", date: "2027-01-17", title: "Stopp", criteria: [{ text: "a", done: true }, { text: "b", done: "yes" }, {}] }],
      areas: [{ name: "Module", done: 3, total: 8 }, { name: "ohne total" }] });
    assert.deepEqual(r.status.milestones.map((m) => [m.title, m.state, m.end]), [["Deutsch", "planned", ""], ["Testwoche", "planned", "2027-01-24"]]);
    assert.ok(r.errors.some((e) => e.startsWith("milestones[2]")));
    assert.deepEqual(r.status.gates.map((g) => g.id), ["G1", "G3"]);
    assert.deepEqual(r.status.gates[0].criteria, [{ text: "a", done: true }, { text: "b", done: false }]);
    assert.equal(r.status.areas.length, 1);
    assert.equal(checkStatus({ ...good, gates: [{ id: "G1", date: "17.1." }] }).ok, false);
  });

  it("places bars, gate lines and today on the timeline", () => {
    const ms = [{ date: "2027-01-01", end: "", title: "R20.1", state: "done" }, { date: "2027-01-03", end: "2027-01-09", title: "Bau", state: "next" }];
    const gates = [{ id: "G1", date: "2027-01-09", title: "Stopp", criteria: [] }, { id: "G3", date: "", title: "Verkauf", criteria: [] }];
    const t = timeline(ms, gates, "2027-01-02");
    assert.equal(t.from, "2027-01-01");
    assert.equal(t.to, "2027-01-10");
    assert.equal(t.rows[0].left, 0);
    assert.ok(Math.abs(t.rows[1].width - (7 / 9) * 100) < 1e-9);
    assert.equal(t.gates.length, 1);
    assert.equal(t.gates[0].left, 100);
    assert.ok(Math.abs(t.today - (1.5 / 9) * 100) < 1e-9);
    assert.deepEqual(t.ticks.map((k) => k.date), ["2027-01-04"]);
  });

  it("orders the phone plan, finds the next gate and the last score", () => {
    const ms = [{ date: "2027-01-18", title: "Test" }, { date: "2027-01-03", title: "Bau" }, { date: "2027-01-17", title: "Casino" }];
    const gates = [{ id: "G3", date: "", criteria: [] }, { id: "G1", date: "2027-01-17", criteria: [{ done: true }, { done: false }] }];
    assert.deepEqual(planList(ms, gates).map((x) => x.title ?? x.id), ["Bau", "Casino", "G1", "Test", "G3"]);
    assert.equal(nextGate(gates, "2027-01-02").id, "G1");
    assert.equal(nextGate([{ id: "G1", date: "2027-01-17", criteria: [{ done: true }] }], "2027-01-02"), null);
    assert.equal(lastScore({ rounds: [{ scores: { Gesamt: 6 } }, { scores: { Grafik: 8, Gesamt: 7 } }] }), 7);
    assert.equal(lastScore(null), null);
  });
});
