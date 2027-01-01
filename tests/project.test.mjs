import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { checkStatus, current, daysUntil, scheduleState, scoreNames } from "../src/project/logic.js";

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
});
