// CluPdraft: list helpers of the cockpit page that unlocks clubs (src/clubs/logic.js).
import test from "node:test";
import assert from "node:assert/strict";
import { cardLine, emailsOf, instagramLine, profileText, split, waitingCount, withActive } from "../src/clubs/logic.js";

const ROWS = [
  { id: "a", name: "Turnverein", active: false, created_at: "2026-12-28T10:00:00Z", profile: { angebot: "  Turnen \n für Kinder ", ort: "Wil" } },
  { id: "b", name: "Zither-Club", active: true, created_at: "2026-12-01T10:00:00Z", ig_user_id: "1", ig_username: "zither" },
  { id: "c", name: "Musik", active: false, created_at: "2026-12-29T08:00:00Z", profile: {} },
  { id: "d", name: "Ärzteverein", active: true, created_at: "2026-11-01T10:00:00Z" },
];

test("split: waiting newest first, active by name", () => {
  const { waiting, active } = split(ROWS);
  assert.deepEqual(waiting.map((t) => t.id), ["c", "a"]);
  assert.deepEqual(active.map((t) => t.id), ["d", "b"]);
  assert.deepEqual(split(null), { waiting: [], active: [] });
});

test("only active = false waits (missing field counts as active)", () => {
  assert.equal(waitingCount(ROWS), 2);
  assert.equal(waitingCount([{ id: "x" }]), 0);
  assert.equal(waitingCount(undefined), 0);
});

test("emailsOf drops unknown people", () => {
  assert.deepEqual(emailsOf({ a: ["x@example.ch", "?"] }, "a"), ["x@example.ch"]);
  assert.deepEqual(emailsOf({}, "a"), []);
  assert.deepEqual(emailsOf(null, "a"), []);
});

test("profileText trims, folds spaces and cuts", () => {
  assert.equal(profileText(ROWS[0], "angebot"), "Turnen für Kinder");
  assert.equal(profileText(ROWS[2], "angebot"), "");
  assert.equal(profileText({}, "ort"), "");
  const long = profileText({ profile: { angebot: "x".repeat(500) } }, "angebot", 10);
  assert.equal(long.length, 10);
  assert.ok(long.endsWith("…"));
});

test("instagramLine", () => {
  assert.equal(instagramLine(ROWS[1]), "@zither");
  assert.equal(instagramLine({ ig_user_id: "1" }), "Instagram verbunden");
  assert.equal(instagramLine({}), "Instagram fehlt");
});

test("withActive changes one row only", () => {
  const out = withActive(ROWS, "a", true);
  assert.equal(out.find((t) => t.id === "a").active, true);
  assert.equal(ROWS[0].active, false);
  assert.equal(waitingCount(out), 1);
});

test("cardLine", () => {
  assert.equal(cardLine(ROWS), "2 warten auf Freischaltung · 2 Vereine aktiv");
  assert.equal(cardLine([ROWS[1]]), "1 Verein aktiv");
  assert.equal(cardLine(undefined), "");
});
