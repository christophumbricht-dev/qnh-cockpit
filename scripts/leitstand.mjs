#!/usr/bin/env node
// Leitstand (cockpit → «Leitstand», Christoph 20.12.2026): what the Claude chats on this computer are doing.
// Called by studio-worker.mjs every 5 minutes with its sign-in (no second one, the refresh token rotates).
//   node scripts/leitstand.mjs          shows the snapshot, uploads nothing
//   node scripts/leitstand.mjs --upload signs in and uploads
// Reads only: the chat list of the Claude app, the notes, the routines, the graphics card lock. Names, groups and the
// yearly goal are private and stand in C:\QNH\01_Firma\leitstand.json, not in this public repo.
import { execFileSync } from "node:child_process";
import { closeSync, existsSync, globSync, mkdirSync, openSync, readFileSync, readSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { ROOT, signedIn } from "./qnh-session.mjs";
import { chatRows, countSince, cronText, currentStep, gpuState, memoryRows, nextNo, skillCalls, winOk, workNow } from "./leitstand-lib.mjs";

const QNH = join(ROOT, "..", "..");
const CLAUDE = join(homedir(), ".claude");
const CACHE = join(homedir(), ".qnh-machine", "leitstand-cache.json");
const json = (f, other = null) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return other; } };
const text = (f) => { try { return readFileSync(f, "utf8"); } catch { return ""; } };
const list = (d) => { try { return readdirSync(d); } catch { return []; } };

// skill calls of the last 14 days; each transcript is read only from where the last look stopped
function skills(files, cache, now) {
  const calls = cache.calls ?? [], pos = cache.pos ?? {};
  for (const [f, st] of files) {
    if (now - st.mtimeMs > 15 * 864e5) continue;
    let from = pos[f] ?? 0;
    if (st.size <= from) continue;
    const fd = openSync(f, "r");
    try {
      while (from < st.size) {   // whole lines only, 32 MB at a time
        const buf = Buffer.alloc(Math.min(32 * 1048576, st.size - from));
        const n = readSync(fd, buf, 0, buf.length, from);
        const end = buf.subarray(0, n).lastIndexOf(10);
        if (end < 0) { if (n === buf.length && n === 32 * 1048576) { from += n; continue; } break; }
        calls.push(...skillCalls(buf.subarray(0, end).toString("utf8")));
        from += end + 1;
      }
    } finally { closeSync(fd); }
    pos[f] = from;
  }
  const keep = new Date(now - 15 * 864e5).toISOString().slice(0, 10);
  return { calls: calls.filter(([d]) => d >= keep), pos };
}

// the last 6 MB of a transcript: enough for the task list of the running turn
function tail(f, size) {
  const buf = Buffer.alloc(Math.min(6 * 1048576, size)), fd = openSync(f, "r");
  try { return buf.subarray(0, readSync(fd, buf, 0, buf.length, size - buf.length)).toString("utf8"); } catch { return ""; } finally { closeSync(fd); }
}

function windowsTasks() {
  try {
    const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command",
      "Get-ScheduledTask -TaskName 'QNH*' | ForEach-Object { $i = $_ | Get-ScheduledTaskInfo; [pscustomobject]@{ name = $_.TaskName; on = ($_.State -ne 'Disabled'); code = $i.LastTaskResult; last = $i.LastRunTime.ToUniversalTime().ToString('o') } } | ConvertTo-Json -Compress"],
    { encoding: "utf8", timeout: 20000, windowsHide: true });
    return [JSON.parse(out)].flat();
  } catch { return null; }
}

export function snapshot(now = Date.now()) {
  const conf = json(join(QNH, "01_Firma", "leitstand.json"), {});
  const cache = json(CACHE, {});
  const store = globSync(join(homedir(), "AppData", "Local", "Claude-Data", "*", "claude-code-sessions", "*", "*").replaceAll("\\", "/"));
  const sessions = store.flatMap((d) => list(d).filter((f) => /^local_.+\.json$/.test(f)).map((f) => json(join(d, f)))).filter(Boolean);
  const files = list(join(CLAUDE, "projects")).flatMap((p) => list(join(CLAUDE, "projects", p)).filter((f) => f.endsWith(".jsonl")).map((f) => { const full = join(CLAUDE, "projects", p, f); return [full, statSync(full)]; }));
  const touched = Object.fromEntries(files.map(([f, st]) => [basename(f, ".jsonl"), st.mtimeMs]));
  const used = skills(files, cache, now);
  const win = !cache.win || now - (cache.winAt ?? 0) > 30 * 60_000 ? windowsTasks() ?? cache.win : cache.win;   // PowerShell is slow
  mkdirSync(join(homedir(), ".qnh-machine"), { recursive: true });
  writeFileSync(CACHE, JSON.stringify({ ...used, win, winAt: win === cache.win ? cache.winAt : now }));

  const since = new Date(now - 14 * 864e5).toISOString().slice(0, 10);
  const memory = list(join(CLAUDE, "projects")).flatMap((p) => {
    const dir = join(CLAUDE, "projects", p, "memory");
    const types = Object.fromEntries(list(dir).filter((f) => f.endsWith(".md") && f !== "MEMORY.md").map((f) => [f, /^\s*type:\s*(\w+)/m.exec(text(join(dir, f)))?.[1] ?? ""]));
    return memoryRows(text(join(dir, "MEMORY.md")), types);
  });
  const own = conf.routines ?? {};
  const tasks = store.flatMap((d) => json(join(d, "scheduled-tasks.json"), {}).scheduledTasks ?? []).map((t) => ({
    name: own[t.id]?.name ?? t.displayName ?? t.id, when: cronText(t.cronExpression), text: own[t.id]?.text ?? "", last: t.lastRunAt ?? null, state: t.enabled === false ? "aus" : "läuft" }));
  const worker = text(join(homedir(), ".qnh-machine", "studio-worker.log")).trim().split("\n").filter((l) => / run \S+ (done|failed)/.test(l)).at(-1) ?? "";
  for (const w of win ?? []) {
    if (!own[w.name]) continue;   // helpers without a meaning for Christoph stay away
    const broken = !winOk(w.code) || (own[w.name].worker && /failed/.test(worker));
    tasks.push({ name: own[w.name].name, when: own[w.name].when, text: own[w.name].text + (broken && own[w.name].broken ? ` ${own[w.name].broken}` : ""), last: w.last, state: !w.on ? "aus" : broken ? "kaputt" : "läuft" });
  }
  const R = join(QNH, "render");
  const gpu = gpuState(text(join(R, "_gpu_owner.txt")), Object.fromEntries(list(join(R, "_gpu_wait")).map((n) => [n, text(join(R, "_gpu_wait", n)).trim()])), now);
  const chats = chatRows(sessions, touched, conf.groups ?? [], now, { gpu, names: conf.names ?? [] });
  const fileOf = new Map(files.map(([f, st]) => [basename(f, ".jsonl"), [f, st.size]]));
  const stepOf = (id) => {
    const [f, size] = fileOf.get(sessions.find((s) => s.sessionId === id)?.cliSessionId) ?? [];
    return f ? currentStep(tail(f, size)) : "";
  };
  return {
    chats,
    now: workNow(chats, stepOf, gpu, { names: conf.names ?? [], paused: existsSync(join(R, "_gpu_pause")), hour: new Date(now).getHours(), now }),
    memory,
    skills: (conf.skills ?? []).map((s) => ({ name: s.name, text: s.text, uses: countSince(used.calls, s.id, since) })),
    helpers: conf.helpers ?? [],
    routines: [...(conf.week ?? []), ...tasks],
    gpu,
    nextNo: nextNo(sessions),
    goal: conf.goal ?? null,
    lernen: conf.lernen ?? null,   // learning packages and courses (Christoph 22.12.2026)
    infra: conf.infra ?? null,   // devices, accounts, apps and what needs what (Christoph 20.12.2026)
  };
}

export async function upload(sb, machine = "gaming") {
  const data = snapshot();
  const { error } = await sb.from("leitstand").upsert({ machine, data, updated_at: new Date().toISOString() });
  if (error && !/does not exist|could not find/i.test(error.message)) throw new Error(`Leitstand: ${error.message}`);   // table not there yet: quiet
  return error ? null : data;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const t = Date.now();
  const up = process.argv.includes("--upload");
  const d = up ? await upload(await signedIn()) : snapshot();
  if (!d) { console.log("Tabelle fehlt noch: Migration 20261220230000_leitstand.sql einspielen."); process.exit(0); }
  for (const c of d.chats.slice(0, 30)) console.log(`${c.state.padEnd(5)} ${c.group.padEnd(8)} ${c.title}  |  ${c.text.slice(0, 80)}`);
  console.log(`${d.chats.length} Chats, ${d.memory.length} Notizen, Skills ${d.skills.map((s) => `${s.name} ${s.uses}`).join(", ")}\n${d.routines.map((r) => `${r.state} · ${r.when} · ${r.name}`).join("\n")}\nNächste freie Chat-Nummer: ${d.nextNo}\nGrafikkarte: ${JSON.stringify(d.gpu)}\n${Math.round(JSON.stringify(d).length / 1024)} KB, ${Date.now() - t} ms${up ? ", hochgeladen" : ""}`);
  process.exit(0);
}
