// CluPdraft: list helpers of the cockpit page that unlocks clubs (src/clubs/logic.js).
import test from "node:test";
import assert from "node:assert/strict";
import { budgetOf, cardLine, igHandle, emailsOf, faults, instagramLine, monthStart, monthTotal, profileText, spentBy, split, waitingCount, withActive } from "../src/clubs/logic.js";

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
  assert.deepEqual(split(null), { waiting: [], active: [], blocked: [] });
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

// ---- faults and AI costs ----
const NOW = Date.parse("2026-12-29T12:00:00Z");
const iso = (h) => new Date(NOW + h * 36e5).toISOString();
const CLUBS = [
  { id: "fc", name: "FC", active: true, ig_user_id: "1", token_expires_at: iso(24 * 5), monthly_budget_usd: 3 },
  { id: "tv", name: "TV", active: true, ig_user_id: "2", token_expires_at: iso(24 * 60), monthly_budget_usd: 3 },
  { id: "new", name: "Neu", active: false, ig_user_id: "3", token_expires_at: iso(-1), monthly_budget_usd: 3 },
];

test("monthStart is the first of the month in UTC", () => {
  assert.equal(monthStart(new Date("2026-12-29T23:30:00Z")), "2026-12-01T00:00:00.000Z");
  assert.equal(monthStart(new Date("2027-01-01T00:10:00Z")), "2027-01-01T00:00:00.000Z");
});

test("spentBy sums per club from a date, budgetOf gives the share", () => {
  const sp = spentBy([{ tenant_id: "fc", cost_usd: "0.5", at: "2026-12-02T00:00:00Z" }, { tenant_id: "fc", cost_usd: 1, at: "2026-12-20T00:00:00Z" },
    { tenant_id: "fc", cost_usd: 9, at: "2026-11-30T00:00:00Z" }], "2026-12-01T00:00:00.000Z");
  assert.deepEqual(sp, { fc: 1.5 });
  assert.deepEqual(budgetOf(CLUBS[0], sp), { spent: 1.5, budget: 3, share: 0.5 });
  assert.equal(budgetOf({ id: "x" }, sp).share, 0);
  assert.deepEqual(monthTotal(CLUBS, { fc: 1.5, tv: 0 }), { usd: 1.5, clubs: 1, budget: 6 });
});

test("faults: failed (urgent 48 h, shown 14 days), late, token, budget; waiting clubs ignored", () => {
  const posts = [
    { id: "a", tenant_id: "fc", status: "failed", updated_at: iso(-10), last_error: "Bild zu gross" },
    { id: "b", tenant_id: "tv", status: "failed", updated_at: iso(-24 * 5) },
    { id: "c", tenant_id: "tv", status: "failed", updated_at: iso(-24 * 20) },
    { id: "d", tenant_id: "tv", status: "approved", scheduled_at: iso(-4) },
    { id: "e", tenant_id: "tv", status: "approved", scheduled_at: iso(-1) },
    { id: "f", tenant_id: "new", status: "failed", updated_at: iso(-1) },
  ];
  const f = faults(CLUBS, posts, { tv: 2.8 }, NOW);
  const by = Object.fromEntries(f.map((x) => [x.key, x]));
  assert.deepEqual(Object.keys(by).sort(), ["budget:tv", "failed:a", "failed:b", "late:d", "token:fc"]);
  assert.equal(by["failed:a"].urgent, true);
  assert.equal(by["failed:a"].sub, "Bild zu gross");
  assert.equal(by["failed:b"].urgent, false);
  assert.equal(by["late:d"].urgent, true);
  assert.equal(by["token:fc"].urgent, true);
  assert.match(by["token:fc"].title, /in 5 Tagen/);
  assert.equal(by["budget:tv"].urgent, true);
  assert.match(by["budget:tv"].title, /93 %/);
});

test("budget: 80 % on the page only, 100 % says the AI stops", () => {
  const warn = faults(CLUBS, [], { tv: 2.5 }, NOW).find((x) => x.kind === "budget");
  assert.equal(warn.urgent, false);
  const out = faults(CLUBS, [], { tv: 3.1 }, NOW).find((x) => x.kind === "budget");
  assert.match(out.sub, /nichts mehr/);
  assert.equal(faults(CLUBS, [], { tv: 1 }, NOW).some((x) => x.kind === "budget"), false);
});

test("token without an end date or without Instagram is no fault", () => {
  assert.deepEqual(faults([{ id: "x", name: "X", active: true, ig_user_id: "1" }, { id: "y", name: "Y", active: true, token_expires_at: iso(1) }], [], {}, NOW), []);
});

test("igHandle: @name, name or link, nothing else", () => {
  const h = (v) => igHandle({ profile: { instagram: v } });
  assert.equal(h("@tv_wil"), "tv_wil");
  assert.equal(h(" tv.wil "), "tv.wil");
  assert.equal(h("https://www.instagram.com/tv_wil/?hl=de"), "tv_wil");
  assert.equal(h("instagram.com/tv_wil"), "tv_wil");
  assert.equal(h("TV Wil"), "");
  assert.equal(h("javascript:alert(1)"), "");
  assert.equal(h("x".repeat(31)), "");
  assert.equal(igHandle({}), "");
});

test("blocked clubs (active false + profile.blocked) are neither waiting nor active", () => {
  const rows = [...ROWS, { id: "x", name: "Gesperrt", active: false, profile: { blocked: true } }, { id: "y", name: "Wieder offen", active: false, profile: { blocked: false } }];
  const { waiting, active, blocked } = split(rows);
  assert.deepEqual(blocked.map((t) => t.id), ["x"]);
  assert.ok(waiting.some((t) => t.id === "y"));
  assert.equal(active.some((t) => t.id === "x"), false);
  assert.equal(waitingCount(rows), 3);
  assert.match(cardLine(rows), /1 gesperrt/);
  const back = withActive(rows, "x", true);
  assert.equal(back.find((t) => t.id === "x").profile.blocked, false);
  assert.equal(withActive(rows, "b", false).find((t) => t.id === "b").profile.blocked, true);
  assert.deepEqual(faults([{ id: "x", name: "G", active: false, ig_user_id: "1", token_expires_at: "2000-01-01T00:00:00Z", profile: { blocked: true } }], [], {}, Date.now()), []);
});
