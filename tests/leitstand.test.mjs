// Leitstand: the snapshot of the gaming PC (scripts/leitstand-lib.mjs), the page logic and the rules of the table.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { chatNo, chatRows, chatState, countSince, cronText, currentStep, gpuState, memoryRows, nextNo, scrub, shortTitle, skillCalls, winOk, workNow } from "../scripts/leitstand-lib.mjs";
import { goalSum, headline, isStale, monday, topChats, weekCompare } from "../src/leitstand/logic.js";
import { workNowHtml } from "../src/leitstand/worknow.js";

const NOW = Date.parse("2026-12-20T16:00:00Z");
const min = (n) => NOW - n * 60_000;
const session = (o) => ({ sessionId: "local_1", cliSessionId: "c1", title: "43 · A380-Reel: Wer arbeitet (Dezember)", lastActivityAt: min(60), lastAssistantUuid: "u", ...o });
const sum = (o) => ({ summarizes_uuid: "u", status_category: "completed", ...o });

test("titles and numbers", () => {
  assert.equal(shortTitle("37 · Reel: Smoke in the cockpit (Januar)"), "Smoke in the cockpit");
  assert.equal(shortTitle("44 · Reel Spin Recovery (Dezember)"), "Spin Recovery");
  assert.equal(shortTitle(""), "Ohne Titel");
  assert.equal(chatNo("07 · Korridore"), 7);
  assert.equal(chatNo("777 Cockpit"), null);
  assert.equal(nextNo([{ title: "07 · a" }, { title: "55 · b" }, { title: "c" }]), 56);
  assert.equal(nextNo([]), 1);
});

test("state of a chat", () => {
  assert.equal(chatState(session({}), min(1), NOW), "work");
  assert.equal(chatState(session({ postTurnSummary: sum({ status_category: "blocked" }) }), min(1), NOW), "wait");
  assert.equal(chatState(session({ postTurnSummary: sum({ status_category: "blocked" }), lastActivityAt: min(60 * 24 * 4) }), min(1), NOW), "rest");   // renamed a minute ago, the question is old
  assert.equal(chatState(session({ postTurnSummary: sum({ goes_on: true }) }), min(5), NOW), "queue");
  assert.equal(chatState(session({ postTurnSummary: { ...sum({ status_category: "blocked" }), summarizes_uuid: "old" } }), min(1), NOW), "work");
});

test("rows: no archive, no routines, waiting first, graphics card, number and short name", () => {
  const rows = chatRows([
    session({ sessionId: "a", postTurnSummary: sum({}), spawnedFrom: { name: "a380-crew" }, bridgeSessionIds: ["session_X1"] }),
    session({ sessionId: "b", title: "01 · ChasR App", postTurnSummary: sum({ status_category: "blocked", needs_action: "Ja oder nein? password: geheim1" }) }),
    session({ sessionId: "c", isArchived: true }), session({ sessionId: "d", scheduledTaskId: "x" }),
    session({ sessionId: "e", title: "Chief of Staff", postTurnSummary: sum({}) }),
    session({ sessionId: "f", title: "Alt", postTurnSummary: sum({}), lastActivityAt: min(60 * 24 * 20) }),
  ], {}, [{ id: "apps", title: "chasr" }], NOW, { gpu: { owner: "a380-crew" }, names: [{ title: "A380", short: "A380" }] });
  assert.deepEqual(rows.map((r) => [r.id, r.state, r.group]), [["b", "wait", "apps"], ["a", "render", "leeside"], ["e", "rest", "leeside"]]);
  assert.equal(rows[0].text, "Ja oder nein? password: [entfernt]");
  assert.deepEqual([rows[1].no, rows[1].short, rows[1].web], [43, "A380", "session_X1"]);
  assert.equal(rows[2].chief, true);
});

test("nothing secret leaves the computer", () => {
  assert.ok(!scrub("Key eyJhbGciOiJIUzI1NiJ9.abc und sk_live_1234567890abcdef").match(/eyJ|sk_live/));
  assert.equal(scrub("Passwort ist Hallo123 jetzt"), "Passwort ist [entfernt] jetzt");
  assert.equal(scrub("Der Token läuft am 18.2. ab"), "Der Token läuft am 18.2. ab");
});

test("notes, routines, skills, graphics card", () => {
  assert.deepEqual(memoryRows("# x\n- [Titel](a.md) — Zeile\n- [Weg](b.md) — fehlt", { "a.md": "feedback" }), [{ title: "Titel", text: "Zeile", kind: "arbeit" }]);
  assert.equal(cronText("30 5 * * *"), "05:30");
  assert.equal(cronText("0 8,12,16,20 * * *"), "08, 12, 16, 20 Uhr");
  assert.equal(cronText("45 4 * * 1"), "Montag 04:45");
  assert.equal(cronText("*/5 * * * *"), "*/5 * * * *");
  assert.ok(winOk(0) && winOk(267009) && !winOk(1));
  const line = JSON.stringify({ timestamp: "2026-12-19T10:00:00Z", message: { content: [{ type: "tool_use", name: "Skill", input: { skill: "gaming-pc-render:gaming-pc-render" } }] } });
  const calls = skillCalls(`${line}\n{"half`);
  assert.equal(countSince(calls, "gaming-pc-render", "2026-12-18"), 1);
  assert.equal(countSince(calls, "gaming-pc-render", "2026-12-20"), 0);
  const s = NOW / 1000;
  assert.deepEqual(gpuState(`vorrat-leeside-a380-crew ${s} 20.12.`, { "leeside-spin": s - 10, alt: s - 900 }, NOW), { owner: "a380-crew", since: new Date(NOW).toISOString(), waiting: ["spin"] });
  assert.equal(gpuState("", {}, NOW).owner, null);
});

test("this week against the last one", () => {
  assert.equal(monday(NOW), "2026-12-14");
  assert.equal(monday(Date.parse("2026-12-20T23:30:00Z")), "2026-12-21");   // already Monday in Zurich
  const reel = (media_id, posted_at, views, skip) => ({ media_id, day: "2026-12-20", posted_at, views, skip, saved: 10, shares: 1, caption: `${media_id}\nmore` });
  const w = weekCompare({
    reels: [reel("a", "2026-12-15T12:00:00Z", 1000, 40), reel("b", "2026-12-16T12:00:00Z", 300, 60), { ...reel("a", "2026-12-15T12:00:00Z", 500, 40), day: "2026-12-19" }, reel("c", "2026-12-08T12:00:00Z", 800, 50)],
    snaps: [{ media_id: "a", slot_h: 24, views: 900 }, { media_id: "c", slot_h: 24, views: 700 }],
    followers: [{ day: "2026-12-06", followers: 100 }, { day: "2026-12-13", followers: 150 }, { day: "2026-12-20", followers: 170 }],
  }, NOW);
  assert.deepEqual([w.cur.views, w.old.views, w.cur.after24, w.cur.keep, w.cur.followers, w.old.followers], [1300, 800, 900, 50, 20, 50]);
  assert.deepEqual(w.cur.rows.map((r) => r.title), ["a", "b"]);
  assert.equal(w.better, 3);
  assert.match(headline(w), /^Besser als letzte Woche/);
  assert.match(headline(weekCompare({}, NOW)), /noch kein Reel/);
});

test("net, age and goal", () => {
  const c = (id, state, group = "x") => ({ id, state, group });
  const ids = (list, n) => topChats(list, "x", n).map((x) => x.id).join("");
  const many = [c(1, "wait"), c(2, "wait"), c(3, "wait"), c(4, "work"), c(5, "rest"), c(6, "rest", "y")];
  assert.equal(ids(many, 3), "124");   // two waiting ones, one at work
  assert.equal(ids(many, 5), "12345");
  assert.equal(ids(many.slice(0, 3), 4), "123");
  assert.ok(isStale(new Date(min(30)).toISOString(), NOW) && !isStale(new Date(min(6)).toISOString(), NOW) && isStale(null));
  assert.equal(goalSum({ items: [{ price: 10, start: 5 }, { price: 2, start: 1 }] }, { 1: 4 }), 58);
});

test("table: only admins, safe to run twice", async () => {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role;
    create function public.is_qnh_admin() returns boolean language sql as $$ select coalesce(current_setting('t.admin', true), '') = 'yes' $$;`);
  const sql = readFileSync(new URL("../supabase/migrations/20261220230000_leitstand.sql", import.meta.url), "utf8");
  await db.exec(sql); await db.exec(sql);
  await db.exec("set t.admin = 'yes'; set role authenticated; insert into leitstand (machine, data) values ('gaming', '{}');");
  assert.equal((await db.query("select * from leitstand")).rows.length, 1);
  await db.exec("set t.admin = 'no'");
  assert.equal((await db.query("select * from leitstand")).rows.length, 0);
  await assert.rejects(db.query("insert into leitstand (machine, data) values ('laptop', '{}')"));
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select * from leitstand"));
  await db.close();
});

test("infrastructure: what needs what, what falls out", async () => {
  const { fallsOut, islandPlaces, needsOf, usedBy } = await import("../src/leitstand/logic.js");
  const f = { nodes: ["mail", "db", "git", "app", "reel", "lone"].map((id) => ({ id, island: id === "app" || id === "reel" ? "apps" : "dienste" })),
    edges: [["db", "mail"], ["git", "mail"], ["app", "db"], ["app", "git"], ["reel", "app"]] };
  assert.deepEqual(needsOf(f, "app"), ["db", "git"]);
  assert.deepEqual(usedBy(f, "mail"), ["db", "git"]);
  assert.deepEqual(fallsOut(f, "mail"), ["db", "git", "app", "reel"]);   // through others, in the order of the nodes
  assert.deepEqual(fallsOut(f, "reel"), []);
  assert.deepEqual(fallsOut({ nodes: [{ id: "a" }, { id: "b" }], edges: [["a", "b"], ["b", "a"]] }, "a"), ["b"]);   // a loop ends
  assert.deepEqual(fallsOut(null, "a"), []);
  const { at, size } = islandPlaces(f.nodes, { dienste: { x: 100, y: 100, cols: 2 }, apps: { x: 500, y: 100, cols: 3 }, leer: { x: 0, y: 0, cols: 2 } });
  assert.equal(at.size, 6);
  assert.equal(size.leer.n, 0);
  assert.equal(at.get("app")[1], at.get("reel")[1]);   // one row
  assert.equal(at.get("app")[0] + at.get("reel")[0], 1000);   // centred on the island
  assert.notEqual(at.get("mail")[1], at.get("lone")[1]);   // 4 in 2 columns: 2 rows
});

const call = (id, name, input) => JSON.stringify({ message: { content: [{ type: "tool_use", id, name: `mcp__ccd_turn__${name}`, input }] } });
test("current step of a chat: list replayed, double lines count once, wrap-up clears", () => {
  const list = call("1", "update_plan", { items: [{ content: "Lesen", status: "in_progress" }, { content: "Bauen", status: "pending" }, { content: "Prüfen", status: "pending" }] });
  const next = call("2", "update_plan", { advance: true });
  assert.equal(currentStep(list), "Lesen");
  assert.equal(currentStep([list, next, next].join("\n")), "Bauen");
  assert.equal(currentStep([list, call("3", "update_plan", { done: [1, 2], start: 3 })].join("\n")), "Prüfen");
  assert.equal(currentStep([list, call("4", "wrap_up", { recap: "x" })].join("\n")), "");
  assert.equal(currentStep(`half {"mcp__ccd_turn__\n${next}`), "");
  assert.equal(currentStep(call("5", "update_plan", { items: [{ content: "Token ist abc123 prüfen", status: "in_progress" }] })), "Token ist [entfernt] prüfen");
});

test("what runs now: working chats, fresh queue only, pause of the graphics card", () => {
  const at = (m) => new Date(min(m)).toISOString();
  const rows = [{ id: "a", title: "A380-Reel", state: "work", at: at(1) }, { id: "b", title: "Perlan", state: "queue", at: at(20) }, { id: "c", title: "Alt", state: "queue", at: at(600) }, { id: "d", title: "Ruhig", state: "rest", at: at(5) }];
  const n = workNow(rows, () => "Bauen", { owner: "hacienda-172", since: at(60), waiting: ["x", "y"] }, { names: [{ title: "Hacienda", short: "Hacienda" }], paused: true, hour: 19, now: NOW });
  assert.deepEqual(n, { chats: [{ title: "A380-Reel", step: "Bauen" }], waiting: ["Perlan"], gpu: { name: "Hacienda", since: at(60), waiting: 2, pause: "23:00" } });
  assert.equal(workNow([], () => "", { owner: null, waiting: [] }).gpu, null);
});

test("card: live, quiet, stale, no data, escaped", () => {
  const at = new Date(min(2)).toISOString(), row = (now) => ({ updated_at: at, now });
  const live = workNowHtml(row({ chats: [{ title: "<b>x</b>", step: "Bauen" }], waiting: [], gpu: null }), NOW);
  assert.ok(live.includes("Ich arbeite gerade") && live.includes("Bauen") && !live.includes("<b>x</b>"));
  const pause = workNowHtml(row({ chats: [], waiting: [], gpu: { name: "Hacienda", waiting: 1, pause: "23:00" } }), NOW);
  assert.ok(pause.includes("Gerade arbeite ich an nichts") && pause.includes("Pause bis 23:00") && pause.includes("1 Auftrag wartet"));
  assert.ok(workNowHtml(row({ chats: [], waiting: [], gpu: { name: "H", waiting: 0, pause: null } }), NOW).includes("Ich arbeite gerade"));
  assert.ok(workNowHtml({ ...row({ chats: [{ title: "x", step: "" }], waiting: [], gpu: null }), updated_at: at }, NOW + 60 * 60_000).includes("Keine aktuelle Meldung"));
  assert.equal(workNowHtml(null, NOW), "");
  assert.equal(workNowHtml({ updated_at: at, now: null }, NOW), "");
  assert.equal((workNowHtml(row({ chats: Array.from({ length: 7 }, (_, i) => ({ title: `c${i}`, step: "" })), waiting: [], gpu: null }), NOW).match(/<li>/g)).length, 6);
});
