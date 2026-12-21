// Leitstand, pure part (tests/leitstand.test.mjs): the files of the Claude app on this computer → one small snapshot.
const MIN = 60_000, DAY = 86_400_000;

// nothing secret leaves the computer, even if a chat wrote it into its report
export const scrub = (t) => String(t ?? "")
  .replace(/\b(?:eyJ|sk[-_]|sb_|gh[pousr]_|github_pat_|EAA|AKIA)[\w.\-]{10,}/g, "[entfernt]")
  .replace(/\b(passwort|password|kennwort|token|api[- ]?key|schlüssel|secret|pin)(\s*(?:ist|lautet|is|:|=)\s*)\S+/gi, "$1$2[entfernt]");
const cut = (t, n) => { const s = scrub(t).replace(/\s*⏎\s*/g, " ").replace(/[*`#]/g, "").replace(/\s+/g, " ").trim(); return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s; };

// «01 · Reel: Smoke in the cockpit (Januar)» → «Smoke in the cockpit»
export function shortTitle(title) {
  const s = String(title ?? "").replace(/^\d+\s*·\s*/, "").replace(/^(?:Reels?|Produktion)\s*(?:\d[\d.]*)?\s*(?::\s*|\s(?=[A-Z]))/, "").replace(/\s*\([^)]*\)\s*$/, "").trim();
  return s || "Ohne Titel";
}

// every working chat carries its number in the title («43 · A380», Christoph 20.12.2026); numbers are never given twice
export const chatNo = (title) => Number(/^(\d+)\s*·/.exec(String(title ?? ""))?.[1]) || null;
export const nextNo = (sessions) => Math.max(0, ...sessions.map((s) => chatNo(s.title) ?? 0)) + 1;

// waits for Christoph | works | waits for something else (graphics card, another program) | rests
const fresh = (s) => Boolean(s.postTurnSummary) && s.postTurnSummary.summarizes_uuid === s.lastAssistantUuid;
// a new name also touches the transcript, so its time counts only while a turn is running (no report yet)
const activeAt = (s, touched) => (fresh(s) ? s.lastActivityAt ?? 0 : Math.max(touched ?? 0, s.lastActivityAt ?? 0));
export function chatState(s, touched, now) {
  const sum = fresh(s) ? s.postTurnSummary : null;
  const age = now - activeAt(s, touched);
  if (!sum && age < 10 * MIN) return "work";
  if (sum?.status_category === "blocked" && age < 3 * DAY) return "wait";
  if (sum?.goes_on && age < 2 * DAY) return "queue";
  return "rest";
}

export function groupOf(s, groups) {
  const title = String(s.title ?? "");
  for (const g of groups) if ((g.title && new RegExp(g.title, "i").test(title)) || (g.folder && new RegExp(g.folder, "i").test(s.cwd ?? ""))) return g.id;
  return "leeside";
}

// sessions = records of the Claude app; touched = cliSessionId → last change of its transcript (ms)
export function chatRows(sessions, touched, groups, now, { days = 7, gpu = null, names = [] } = {}) {
  const order = { wait: 0, work: 1, render: 1, queue: 2, rest: 3 };
  return sessions.filter((s) => s.sessionId && !s.isArchived && !s.scheduledTaskId && s.title).map((s) => {
    const at = activeAt(s, touched[s.cliSessionId]);
    let state = chatState(s, touched[s.cliSessionId], now);
    if (state !== "wait" && state !== "work" && gpu?.owner && gpuName(s.spawnedFrom?.name) === gpu.owner) state = "render";
    const sum = s.postTurnSummary ?? {};
    const text = state === "wait" ? sum.needs_action || sum.status_detail : s.lastTurnReport || sum.status_detail;
    const web = (s.bridgeSessionIds ?? []).at(-1);
    const short = names.find((n) => new RegExp(n.title, "i").test(s.title))?.short;
    return { id: s.sessionId, no: chatNo(s.title), title: cut(shortTitle(s.title), 70), ...(short ? { short } : {}), ...(/^chief of staff$/i.test(s.title) ? { chief: true } : {}), group: groupOf(s, groups), state, at: new Date(at).toISOString(), text: cut(text, 420), web: /^session_\w+$/.test(web ?? "") ? web : null };
  }).filter((c) => c.state !== "rest" || now - Date.parse(c.at) < days * DAY)
    .sort((a, b) => order[a.state] - order[b.state] || b.at.localeCompare(a.at)).slice(0, 120);
}

// «- [Titel](datei.md) — Zeile» of a MEMORY.md; types = file → type of the note
export function memoryRows(index, types) {
  return String(index).split(/\r?\n/).map((l) => /^- \[(.+?)\]\((.+?)\)\s*[—–-]*\s*(.*)$/.exec(l)).filter((m) => m && types[m[2]] !== undefined)
    .map((m) => ({ title: cut(m[1], 80), text: cut(m[3], 240), kind: { feedback: "arbeit", user: "dich" }[types[m[2]]] ?? "projekt" }));
}

// the step a chat is on: its own task list (update_plan calls in the transcript), replayed from the last whole list on
export function currentStep(text) {
  const seen = new Set();
  let items = [];
  for (const line of String(text).split("\n")) {
    if (!line.includes("mcp__ccd_turn__")) continue;
    let content;
    try { const j = JSON.parse(line); content = j.isSidechain ? null : j.message?.content; } catch { continue; }   // half a line
    for (const b of Array.isArray(content) ? content : []) {
      if (b?.type !== "tool_use" || seen.has(b.id)) continue;
      seen.add(b.id);
      if (b.name === "mcp__ccd_turn__wrap_up") { items = []; continue; }
      if (b.name !== "mcp__ccd_turn__update_plan") continue;
      const i = b.input ?? {};
      if (Array.isArray(i.items)) { items = i.items.map((x) => ({ content: x.content, status: x.status })); continue; }
      if (i.advance) {
        const at = items.findIndex((x) => x.status === "in_progress");
        if (at >= 0) items[at].status = "completed";
        const next = items.find((x) => x.status === "pending");
        if (next) next.status = "in_progress";
      }
      for (const n of i.done ?? []) if (items[n - 1]) items[n - 1].status = "completed";
      if (items[i.start - 1]) items[i.start - 1].status = "in_progress";
    }
  }
  const step = items.find((x) => x.status === "in_progress")?.content;
  return step ? cut(step, 90) : "";
}

// small part of the snapshot for «Für dich» (Christoph 21.12.2026: «dass ich sehe, dass was läuft»)
export function workNow(chats, stepOf, gpu, { names = [], paused = false, hour = 0, now = Date.now() } = {}) {
  const name = (c) => c.short ?? c.title;
  return {
    chats: chats.filter((c) => c.state === "work").map((c) => ({ title: cut(c.title, 60), step: stepOf(c.id) })),
    waiting: chats.filter((c) => c.state === "queue" && now - Date.parse(c.at) < 3 * 60 * MIN).map(name),
    gpu: gpu?.owner ? { name: names.find((n) => new RegExp(n.title, "i").test(gpu.owner))?.short ?? gpu.owner.replaceAll("-", " "), since: gpu.since, waiting: gpu.waiting.length, pause: paused ? (hour < 12 ? "08:00" : "23:00") : null } : null,
  };
}

// the few cron forms in use → German
export function cronText(cron) {
  const [m, h, dom, , dow] = String(cron).split(/\s+/);
  if (!/^\d+$/.test(m) || !/^[\d,]+$/.test(h ?? "")) return String(cron);
  const hours = h.split(",");
  const time = hours.length > 1 && m === "0" ? `${hours.map((x) => x.padStart(2, "0")).join(", ")} Uhr` : hours.map((x) => `${x.padStart(2, "0")}:${m.padStart(2, "0")}`).join(", ");
  const names = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
  const day = /^[0-7]$/.test(dow) ? names[dow] : "";
  return [day || (dom !== "*" ? `am ${dom}. des Monats` : ""), time].filter(Boolean).join(" ");
}

// 0 = fine, 267009 = runs, 267011 = has not run yet, 2147946720 = still running, so the new start was left out
export const winOk = (code) => [0, 267009, 267011, 2147946720].includes(Number(code));

// skill calls in transcript lines → [[day, name]]
export function skillCalls(text) {
  const out = [];
  for (const line of String(text).split("\n")) {
    if (!line.includes('"name":"Skill"')) continue;
    try {
      const j = JSON.parse(line);
      for (const b of j.message?.content ?? []) if (b?.type === "tool_use" && b.name === "Skill" && b.input?.skill) out.push([String(j.timestamp ?? "").slice(0, 10), String(b.input.skill).split(":").at(-1)]);
    } catch { /* half a line */ }
  }
  return out;
}
export const countSince = (calls, name, since) => calls.filter(([d, n]) => n === name && d >= since).length;

// owner file and waiting list of render/_tools/gpu_lock.sh
export const gpuName = (n) => String(n ?? "").replace(/^vorrat-/, "").replace(/^leeside-/, "");
export function gpuState(owner, waits, now) {
  const [name, since] = String(owner ?? "").trim().split(" ");
  return { owner: name ? gpuName(name) : null, since: name && Number(since) ? new Date(since * 1000).toISOString() : null,
    waiting: [...new Set(Object.entries(waits ?? {}).filter(([, t]) => now / 1000 - Number(t) < 300).map(([n]) => gpuName(n)))] };
}
