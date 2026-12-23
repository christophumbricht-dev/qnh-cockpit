#!/usr/bin/env node
// The briefing in the cockpit (page «Briefing»): Christoph goes through the points, the chat gets his answers.
//
//   npm run briefing -- neu <punkte.json>       { "slot": "morgen" | "abend", "punkte": [{ "title", "text", "advice", "minutes", "image", "link", "yes" }] }
//                                               image = file on this PC; link = "#studio/<slug>" (approvals happen there, "yes": "Erledigt")
//                                               chat = name of a Claude chat, open = its link from list_sessions (button «In Claude öffnen»); info: true = not a question
//   npm run briefing -- antworten               answers that nobody has worked on yet
//   npm run briefing -- erledigt <id> [<id> …]  worked on (then Christoph can no longer change the answer)
//   npm run briefing -- warten                  runs until stopped: prints new answers once Christoph has paused for a minute
import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { fail, signedIn } from "./qnh-session.mjs";
import { PREFIX, answerLine, parsePoint, pointRow, toDo } from "../src/briefing/logic.js";

const TYPES = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp" };
const must = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };
const COLS = "id, title, body, status, answer, decided_at";
const table = (sb) => sb.from("studio_requests");
const briefingRows = (sb, statuses) => table(sb).select(COLS).eq("kind", "other").like("body", `${PREFIX}%`).in("status", statuses).order("created_at").limit(200);
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());

async function create(sb, file) {
  if (!file) throw new Error("npm run briefing -- neu <punkte.json>");
  const { slot, punkte } = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
  if (!["morgen", "abend"].includes(slot)) throw new Error("slot muss morgen oder abend sein.");
  if (!Array.isArray(punkte) || !punkte.length || punkte.length > 20) throw new Error("Es braucht 1 bis 20 Punkte.");
  if (punkte.filter((p) => !/^#studio\/./.test(p.link ?? "") && p.info !== true).length > 5) throw new Error("Höchstens 5 Fragen (Beiträge aus dem Studio und Infos zählen nicht dazu).");
  const id = `${today()}-${slot}`;
  // a wrong file must not hide the real briefing: the page shows the latest slot of the day, so «abend» only from the afternoon on
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  if (slot === "abend" && hour < 15) throw new Error(`slot «abend» um ${hour} Uhr: falsche Datei? Das Abendbriefing kommt erst ab 15 Uhr.`);
  if (slot === "morgen" && hour >= 15) throw new Error(`slot «morgen» um ${hour} Uhr: falsche Datei? Das Morgenbriefing kommt vor 15 Uhr.`);
  const rows = punkte.map((p, i) => pointRow(id, i + 1, p));   // check everything before the first write
  for (const [i, p] of punkte.entries()) {
    if (!p.image) continue;
    const type = TYPES[extname(p.image).toLowerCase()];
    if (!type) throw new Error(`Punkt ${i + 1}: Bild muss jpg, png oder webp sein.`);
    const path = `briefing/${id}/${i + 1}-${Date.now()}${extname(p.image).toLowerCase()}`;
    must(await sb.storage.from("finance").upload(path, readFileSync(p.image), { contentType: type }));
    rows[i] = pointRow(id, i + 1, { ...p, image: path });
  }
  // what was not answered in an earlier briefing leaves the page; the new briefing brings it again if it still counts
  const old = must(await briefingRows(sb, ["pending"])).filter(parsePoint).map((r) => r.id);
  must(await table(sb).insert(rows));
  if (old.length) must(await table(sb).update({ status: "done", done_at: new Date().toISOString() }).in("id", old).eq("status", "pending"));
  console.log(`✓ ${rows.length} Punkte im Cockpit: https://cockpit.setqnh.ch/#briefing`);
}

const answers = async (sb) => toDo(must(await briefingRows(sb, ["approved", "declined"])));

async function done(sb, ids) {
  if (!ids.length) throw new Error("npm run briefing -- erledigt <id>");
  const r = must(await table(sb).update({ status: "done", done_at: new Date().toISOString() }).in("id", ids).in("status", ["approved", "declined"]).like("body", `${PREFIX}%`).select("id"));
  console.log(`✓ ${r.length} erledigt`);
}

async function wait(sb) {
  const told = new Map();   // id → decided_at already printed
  for (;;) {
    try {
      const fresh = (await answers(sb)).filter((p) => told.get(p.id) !== p.decided_at);
      if (fresh.length && fresh.every((p) => Date.now() - Date.parse(p.decided_at) > 60_000)) {
        console.log(`BRIEFING: ${fresh.length} Antworten von Christoph\n${fresh.map(answerLine).join("\n")}`);
        for (const p of fresh) told.set(p.id, p.decided_at);
      }
    } catch (e) { console.error(e.message); }
    await new Promise((r) => setTimeout(r, 45_000));
  }
}

const [cmd, ...rest] = process.argv.slice(2);
try {
  const sb = await signedIn();
  if (cmd === "neu") await create(sb, rest[0]);
  else if (cmd === "antworten") { const a = await answers(sb); console.log(a.length ? a.map(answerLine).join("\n") : "Keine neuen Antworten."); }
  else if (cmd === "erledigt") await done(sb, rest);
  else if (cmd === "warten") await wait(sb);
  else fail("Befehle: neu <punkte.json> | antworten | erledigt <id> … | warten");
  process.exit(0);
} catch (e) { fail(e.message); }
