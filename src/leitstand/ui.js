// Page «Leitstand» (Christoph 20.12.2026): the net of all chats, this week against the last one, routines, notes, goal.
// The layout is the light sketch he chose: always light, also when the cockpit is dark. Private content comes only
// from the database (data.js), nothing of it stands in this file.
import { esc, num, relTime } from "../format.js";
import { zurichToday, addDays, zurichDay } from "../finance/calc.js";
import { rulesHtml } from "../social/rules.js";
import { loadSnapshot, loadWeeks } from "./data.js";
import { BOX, CHECK, STATE, cutText, fallsOut, goalSum, headline, islandPlaces, isStale, needsOf, topChats, usedBy, weekCompare } from "./logic.js";

export const PAGES = [["", "Netz"], ["infra", "Infrastruktur"], ["woche", "Diese Woche"], ["routinen", "Routinen"], ["gedaechtnis", "Gedächtnis"], ["lernen", "Lernpakete"], ["ziel", "1 Million"]];
const C = [625, 440];
const HUB = {
  leeside: { name: ["Leeside", "Lab"], x: 400, y: 262, c: "#0E9AB0", bg: "#DDF5F8", slots: [[400, 100], [205, 100], [110, 182], [110, 264], [110, 346]] },
  apps: { name: ["Projekte"], x: 850, y: 262, c: "#E08A00", bg: "#FFF1D6", slots: [[655, 100], [850, 100], [1045, 100], [1130, 182], [1130, 264]] },
  firma: { name: ["Firma"], x: 965, y: 470, c: "#3E9B4F", bg: "#E3F5E3", slots: [[1145, 352], [1150, 426], [1150, 500], [1145, 574]] },
  memory: { name: ["Gedächtnis"], x: 285, y: 500, c: "#8257C9", bg: "#EEE6FB", slots: [[100, 446], [100, 512], [100, 578]] },
  skills: { name: ["Skills"], x: 455, y: 672, c: "#E0568A", bg: "#FDE6EF", slots: [[150, 680], [190, 762], [375, 815], [565, 815]] },
  helpers: { name: ["Helfer"], x: 800, y: 672, c: "#2F6FD6", bg: "#E2ECFD", slots: [] },
};
// infrastructure: the islands of the sketch Christoph chose (variant 3, 20.12.2026)
const ISL = {
  arbeiten: { name: "Arbeiten", x: 230, y: 190, cols: 2, c: "#2F6FD6", bg: "#E2ECFD" },
  daten: { name: "Daten und Speicher", x: 625, y: 180, cols: 1, c: "#0E9AB0", bg: "#DDF5F8" },
  bauen: { name: "Bauen und Ausliefern", x: 1020, y: 190, cols: 2, c: "#8257C9", bg: "#EEE6FB" },
  apps: { name: "Deine Projekte", x: 625, y: 455, cols: 3, c: "#E08A00", bg: "#FFF1D6" },
  kanaele: { name: "Kanäle", x: 230, y: 680, cols: 2, c: "#E0568A", bg: "#FDE6EF" },
  ki: { name: "KI und Stimme", x: 1020, y: 680, cols: 2, c: "#3E9B4F", bg: "#E3F5E3" },
  auto: { name: "Läuft von selbst", x: 625, y: 815, cols: 3, c: "#6B7A8F", bg: "#EEF1F4" },
};
const KINDS = [["arbeit", "So arbeiten wir"], ["projekt", "Projekte"], ["dich", "Über dich"]];
const one = (v, d = 0) => (v == null ? "–" : d ? (Math.round(v * 10) / 10).toFixed(1).replace(".", ",") : num(Math.round(v)));
const dot = (color) => `<span class="leit-dot" style="background:${color}"></span>`;
const dm = (iso) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.`;
const named = (c, short) => `${c.no ? `${String(c.no).padStart(2, "0")} · ` : ""}${(short && c.short) || c.title}`;

export function createLeitstand({ S, render, errorText, lanes, bills, apps = () => [] }) {
  S.leit = { page: "", loading: false, snap: undefined, weeks: undefined, error: null, weekError: null, dialog: null, kind: "", q: "", goal: readGoal(), infraSel: "" };
  const st = () => S.leit;
  const data = () => st().snap?.data ?? null;
  let opener = null;

  function readGoal() { try { return JSON.parse(localStorage.getItem("qnh-goal")) ?? {}; } catch { return {}; } }
  function setPage(p) { st().page = PAGES.some(([id]) => id === (p ?? "")) ? p ?? "" : ""; st().dialog = null; }

  async function load(force) {
    const s = st();
    if (s.loading || (s.snap !== undefined && !force)) return;
    s.loading = true;
    const [a, b] = await Promise.allSettled([loadSnapshot(), loadWeeks()]);
    if (a.status === "fulfilled") { s.snap = a.value; s.error = null; } else { s.snap ??= null; s.error = errorText(a.reason); }
    if (b.status === "fulfilled") { s.weeks = b.value; s.weekError = null; } else { s.weeks ??= null; s.weekError = errorText(b.reason); }
    s.loading = false;
    render();
  }

  // ---------- net ----------
  const chats = () => data()?.chats ?? [];
  const chief = () => chats().find((c) => c.chief);
  const gridChats = (group, n) => topChats(chats().filter((c) => !c.chief), group, n);

  // what stands in the small cards: title, sub line, colour, and what a click does
  function cards() {
    const d = data(), out = [];
    const add = (hub, i, card) => { const p = HUB[hub].slots[i]; if (p) out.push({ hub, x: p[0], y: p[1], ...card }); };
    const chat = (c) => ({ title: named(c, true), full: named(c), sub: STATE[c.state].label, color: STATE[c.state].color, pulse: c.state === "work" || c.state === "render", hot: c.state === "wait", go: ["leit-chat", c.id] });
    // the apps of the cockpit stand first, also when no chat works on them
    const own = apps().map((a) => ({ title: a.name, sub: a.sub, go: ["go", `#${a.id}`] }));
    for (const [hub, first] of [["leeside", []], ["apps", own]]) [...first, ...gridChats(hub, HUB[hub].slots.length - first.length).map(chat)].forEach((c, i) => add(hub, i, c));
    const n = bills();
    const firm = n ? [{ title: "Finanzen", sub: `${n} ${n === 1 ? "Rechnung" : "Rechnungen"}`, color: STATE.wait.color, hot: true, go: ["go", "#finanzen"] }] : [];
    gridChats("firma", HUB.firma.slots.length - firm.length).forEach((c) => firm.push(chat(c)));
    firm.forEach((c, i) => add("firma", i, c));
    if (d) KINDS.forEach(([id, label], i) => add("memory", i, { title: `${label} · ${d.memory.filter((m) => m.kind === id).length}`, go: ["leit-kind", id] }));
    (d?.skills ?? []).slice(0, 4).forEach((s, i) => add("skills", i, { title: s.name, sub: s.uses ? `${s.uses} Mal gebraucht` : "nicht gebraucht", go: ["leit-skill", i] }));
    return out;
  }

  const key = (go, label) => `class="leit-k" tabindex="0" role="button" data-action="${go[0]}" data-value="${esc(go[1])}" aria-label="${esc(label)}"`;

  function net() {
    const list = cards(), helpers = data()?.helpers ?? [];
    const waves = Array.from({ length: 9 }, (_, i) => `<path d="M-20 ${70 + i * 105} ${Array.from({ length: 8 }, (_, j) => { const x = -20 + j * 180; return `S${x + 90} ${70 + i * 105 + ((i + j) % 2 ? 28 : -28)} ${x + 180} ${70 + i * 105 + 8 * Math.round(Math.sin(i + j))}`; }).join(" ")}"/>`).join("");
    const spokes = Object.values(HUB).map((h) => `<line x1="${C[0]}" y1="${C[1]}" x2="${h.x}" y2="${h.y}" stroke="${h.c}" stroke-width="4" stroke-linecap="round"/>`).join("");
    const lines = list.map((c) => `<line x1="${HUB[c.hub].x}" y1="${HUB[c.hub].y}" x2="${c.x}" y2="${c.y}" stroke="${HUB[c.hub].c}" stroke-width="2" opacity=".5"/>`).join("");
    const boxes = list.map((c) => {
      const w = 182, h = c.sub ? 58 : 44, x = c.x - w / 2, y = c.y - h / 2, t = x + (c.color ? 36 : 16);
      const text = c.sub
        ? `<text x="${t}" y="${c.y - 2}" class="b">${esc(cutText(c.title, c.color ? 16 : 19))}</text><text x="${t}" y="${c.y + 18}" class="s${c.hot ? " hot" : ""}">${esc(c.sub)}</text>`
        : `<text x="${c.x}" y="${c.y + 6}" class="b" text-anchor="middle">${esc(c.title)}</text>`;
      return `<g ${key(c.go, `${c.full ?? c.title}${c.sub ? `, ${c.sub}` : ""}`)}><rect class="box" x="${x}" y="${y}" width="${w}" height="${h}" rx="15" fill="${c.hot ? "#FFF0E8" : "#fff"}" stroke="${c.hot ? STATE.wait.color : HUB[c.hub].c}" stroke-width="${c.hot ? 2.5 : 1.5}"/>${c.color ? `<circle cx="${x + 20}" cy="${c.y - 7}" r="6.5" fill="${c.color}"${c.pulse ? ' class="pulse"' : ""}/>` : ""}${text}</g>`;
    }).join("");
    const panel = helpers.length ? `<line x1="800" y1="672" x2="960" y2="750" stroke="${HUB.helpers.c}" stroke-width="2" opacity=".5"/><rect x="905" y="640" width="325" height="206" rx="20" fill="#E2ECFD" stroke="${HUB.helpers.c}" stroke-width="1.5"/>${helpers.slice(0, 8).map((p, i) => {
      const x = 917 + (i % 2) * 154, y = 652 + (i >> 1) * 47;
      return `<g ${key(["leit-helper", i], p.name)}><rect class="box" x="${x}" y="${y}" width="147" height="39" rx="11" fill="#fff"/><text x="${x + 73.5}" y="${y + 25}" class="m" text-anchor="middle">${esc(p.name)}</text></g>`;
    }).join("")}` : "";
    const hubs = Object.entries(HUB).map(([id, h]) => `<g ${key(["leit-hub", id], `${h.name.join(" ")}, alle zeigen`)}><circle class="box" cx="${h.x}" cy="${h.y}" r="${h.name[0].length > 8 ? 62 : 54}" fill="${h.bg}" stroke="${h.c}" stroke-width="4"/>${h.name.map((n, i) => `<text x="${h.x}" y="${h.y + 6 + (i - (h.name.length - 1) / 2) * 21}" class="h" text-anchor="middle">${n}</text>`).join("")}</g>`).join("");
    const boss = chief();
    const mid = `<g ${boss ? key(["leit-chat", boss.id], "Chief of Staff") : ""}><circle class="box" cx="${C[0]}" cy="${C[1]}" r="74" fill="#0B7285" stroke="#fff" stroke-width="6"/><text x="${C[0]}" y="${C[1] - 4}" class="c" text-anchor="middle">Chief of</text><text x="${C[0]}" y="${C[1] + 23}" class="c" text-anchor="middle">Staff</text></g>`;
    return `<svg class="leit-net" viewBox="0 0 1250 870" role="group" aria-label="Netz aller Chats"><g class="waves">${waves}</g>${spokes}${lines}${panel}${boxes}${hubs}${mid}</svg>
      <p class="leit-legend">${dot(STATE.work.color)}arbeitet oder rendert ${dot(STATE.wait.color)}wartet auf dich ${dot(STATE.queue.color)}wartet auf ein Programm ${dot(STATE.rest.color)}ruht</p>`;
  }

  const row = (action, value, color, title, sub, hot) => `<button class="leit-row${hot ? " hot" : ""}" data-action="${action}" data-value="${esc(value)}">${color ? dot(color) : ""}<span><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</span><i aria-hidden="true">›</i></button>`;
  const chatRow = (c) => row("leit-chat", c.id, STATE[c.state].color, named(c), `${STATE[c.state].label} · ${relTime(c.at)}`, c.state === "wait");

  const appRows = () => apps().map((a) => row("go", `#${a.id}`, "", a.name, a.sub)).join("");

  // phone: the same areas as lists
  function lists() {
    const d = data();
    if (!d) return "";
    const part = (id, body) => `<section class="leit-grp" style="background:${HUB[id].bg}"><h2>${HUB[id].name.join(" ")}</h2>${body}</section>`;
    const groups = ["leeside", "apps", "firma"].map((id) => {
      const all = chats().filter((c) => c.group === id);
      const own = id === "apps" ? appRows() : "";
      return all.length || own ? part(id, own + all.slice(0, 5).map(chatRow).join("") + (all.length > 5 ? `<button class="leit-more" data-action="leit-hub" data-value="${id}">Alle ${all.length} zeigen</button>` : "")) : "";
    }).join("");
    return `<div class="leit-lists">${groups}
      ${part("memory", KINDS.map(([id, l]) => row("leit-kind", id, "", `${l} · ${d.memory.filter((m) => m.kind === id).length}`)).join(""))}
      ${part("skills", d.skills.map((s, i) => row("leit-skill", i, "", s.name, s.uses ? `${s.uses} Mal gebraucht` : "nicht gebraucht")).join(""))}
      ${part("helpers", d.helpers.map((s, i) => row("leit-helper", i, "", s.name)).join(""))}</div>`;
  }

  function side() {
    const l = lanes(), d = data();
    const todo = [...l.now, ...l.today].map((t) => `<a class="leit-todo" href="${esc(t.href ?? "#")}"><b>${esc(t.title)}</b>${t.sub ? `<span>${esc(cutText(t.sub, 80))}</span>` : ""}</a>`);
    const asks = chats().filter((c) => c.state === "wait").map((c) => `<button class="leit-todo" data-action="leit-chat" data-value="${esc(c.id)}"><b>${esc(named(c))}</b><span>${esc(cutText(c.text, 90))}</span></button>`);
    const all = [...todo, ...asks];
    const w = weeks(), yesterday = addDays(zurichToday(), -1);
    const best = w ? [...w.cur.rows, ...w.old.rows].filter((r) => zurichDay(r.posted_at) === yesterday)[0] : null;
    const next = (S.social?.value?.posts ?? []).filter((p) => p.status === "approved" && p.scheduled_at && Date.parse(p.scheduled_at) > Date.now()).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)).slice(0, 2);
    const time = (iso) => new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", weekday: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
    return `<aside class="leit-side"><h2>Wartet auf dich</h2>${all.length ? all.slice(0, 5).join("") : `<p class="leit-mu">Nichts. Alles läuft.</p>`}
      ${all.length > 5 ? `<button class="leit-more" data-action="leit-wait">Alle ${all.length} zeigen</button>` : ""}
      ${d ? `<h3>Grafikkarte</h3><p class="leit-mu">${d.gpu.owner ? `${esc(d.gpu.owner)} rechnet${d.gpu.since ? ` seit ${esc(relTime(d.gpu.since).replace(/^vor /, ""))}` : ""}` : "Frei"}${d.gpu.waiting.length ? `, ${d.gpu.waiting.length} warten` : ""}</p>` : ""}
      ${best ? `<h3>Bestes Reel von gestern</h3><a class="leit-big" href="#leitstand/woche"><b>${one(best.views)}</b><span>${esc(cutText(best.title, 60))}</span></a>` : ""}
      ${next.length ? `<h3>Als Nächstes auf Sendung</h3>${next.map((p) => `<p class="leit-mu"><b>${esc(time(p.scheduled_at))}</b> ${esc(cutText(String(p.caption ?? "").split("\n")[0], 42))}</p>`).join("")}` : ""}</aside>`;
  }

  // ---------- infrastructure ----------
  const infra = () => data()?.infra ?? null;
  const node = (id) => infra()?.nodes.find((n) => n.id === id);
  const chip = (id, cls = "") => { const n = node(id); return n ? `<button class="leit-chip ${cls}" data-action="leit-infra" data-value="${esc(id)}">${esc(n.name)}</button>` : ""; };

  function infraMap() {
    const f = infra(), sel = node(st().infraSel)?.id ?? "";
    const { at, size } = islandPlaces(f.nodes, ISL);
    const needs = new Set(sel ? needsOf(f, sel) : []), out = new Set(sel ? fallsOut(f, sel) : []);
    const islands = Object.entries(ISL).filter(([k]) => size[k].n).map(([k, i]) => `<ellipse cx="${i.x}" cy="${i.y}" rx="${size[k].rx}" ry="${size[k].ry}" fill="${i.bg}" stroke="${i.c}" stroke-opacity=".35" stroke-width="1.5"/><text x="${i.x}" y="${i.y - size[k].ry + 27}" class="il" text-anchor="middle" fill="${i.c}">${esc(i.name.toUpperCase())}</text>`).join("");
    const edge = ([a, b]) => {
      const p = at.get(a), q = at.get(b);
      if (!p || !q) return "";
      const mine = sel && (a === sel || b === sel), col = !sel ? "#8AA4B8" : a === sel ? "#0B7285" : b === sel ? "#D64545" : "#8AA4B8";
      const mx = (p[0] + q[0]) / 2 - (q[1] - p[1]) * 0.12, my = (p[1] + q[1]) / 2 + (q[0] - p[0]) * 0.12;
      return `<path d="M${p[0]} ${p[1]} Q${mx.toFixed(0)} ${my.toFixed(0)} ${q[0]} ${q[1]}" fill="none" stroke="${col}" stroke-width="${mine ? 3 : 1.4}" opacity="${mine ? 0.95 : sel ? 0.1 : 0.32}"/>`;
    };
    const mine = (e) => sel && (e[0] === sel || e[1] === sel);
    const edges = [...f.edges.filter((e) => !mine(e)), ...f.edges.filter(mine)].map(edge).join("");   // the lit ones on top
    const boxes = f.nodes.filter((n) => at.has(n.id)).map((n) => {
      const [cx, cy] = at.get(n.id), x = cx - BOX.w / 2, y = cy - BOX.h / 2, isl = ISL[n.island], dark = n.id === "du";
      const state = n.id === sel ? "sel" : out.has(n.id) ? "out" : needs.has(n.id) ? "need" : sel ? "dim" : "";
      const stroke = { sel: "#102A43", out: "#D64545", need: "#0B7285" }[state] ?? isl.c;
      const fill = dark ? "#102A43" : state === "out" ? "#FFF1F1" : "#fff";
      const label = `${n.name}, ${CHECK[n.check]?.label ?? ""}${state === "out" ? ", fällt aus" : state === "need" ? ", wird gebraucht" : ""}`;
      return `<g ${key(["leit-infra", n.id], label)} opacity="${state === "dim" ? 0.45 : 1}"><rect class="box" x="${x}" y="${y}" width="${BOX.w}" height="${BOX.h}" rx="13" fill="${fill}" stroke="${stroke}" stroke-width="${state ? 3 : 1.5}"/>${CHECK[n.check] ? `<circle cx="${x + 17}" cy="${cy - 7}" r="6" fill="${CHECK[n.check].color}"/>` : ""}<text x="${x + 30}" y="${cy - 2}" class="ib"${dark ? ' style="fill:#fff"' : ""}>${esc(cutText(n.name, 17))}</text>${n.note ? `<text x="${x + 30}" y="${cy + 15}" class="is"${dark ? ' style="fill:#C9D6E2"' : ""}>${esc(cutText(n.note, 21))}</text>` : ""}</g>`;
    }).join("");
    return `<svg class="leit-net" viewBox="0 0 1250 895" role="group" aria-label="Infrastruktur: was wovon abhängt">${islands}${edges}${boxes}</svg>
      <p class="leit-legend">${dot(CHECK.ok.color)}in Ordnung ${dot(CHECK.warn.color)}prüfen ${dot(CHECK.bad.color)}fehlt oder kaputt · nach dem Antippen: <b style="color:#0B7285">braucht</b>, <b style="color:#C03A3A">fällt aus</b></p>`;
  }

  function infraSide() {
    const f = infra(), n = node(st().infraSel);
    if (!n) {
      const todo = f.nodes.filter((x) => x.check && x.check !== "ok");
      return `<aside class="leit-side"><h2>Was hängt woran</h2><p class="leit-mu">Tipp auf einen Teil. Dann siehst du, was er braucht und was alles stehen bleibt, wenn er ausfällt.</p>
        <h3>Zu prüfen · ${todo.length}</h3>${todo.map((x) => row("leit-infra", x.id, CHECK[x.check].color, x.name, x.why ?? CHECK[x.check].label)).join("") || `<p class="leit-mu">Nichts. Alles in Ordnung.</p>`}</aside>`;
    }
    const out = fallsOut(f, n.id), needs = needsOf(f, n.id);
    const facts = [["Kosten", n.cost], ["Kostenlimit", n.limit], ["Zwei-Faktor", n.twofa], ["Zuständig", n.owner]].filter(([, v]) => v);
    return `<aside class="leit-side"><h2>${esc(n.name)}</h2><p class="leit-mu">${esc(n.note ?? "")}</p>
      ${CHECK[n.check] ? `<p class="leit-state">${dot(CHECK[n.check].color)}<b>${CHECK[n.check].label}</b></p>` : ""}${n.why ? `<p>${esc(n.why)}</p>` : ""}
      ${facts.length ? `<dl class="leit-facts">${facts.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : ""}
      <h3>Braucht</h3>${needs.length ? `<div class="leit-chips">${needs.map((id) => chip(id, "need")).join("")}</div>` : `<p class="leit-mu">Nichts aus dieser Liste.</p>`}
      <h3>Fällt ${esc(n.name)} aus, steht${out.length ? ` · ${out.length}` : ""}</h3>${out.length ? `<div class="leit-chips">${out.map((id) => chip(id, "out")).join("")}</div>` : `<p class="leit-mu">Nichts sonst.</p>`}
      <button class="leit-more" data-action="leit-infra" data-value="">Auswahl aufheben</button></aside>`;
  }

  function infraLists() {
    const f = infra();
    return `<div class="leit-lists">${Object.entries(ISL).map(([k, i]) => {
      const mine = f.nodes.filter((n) => n.island === k);
      return mine.length ? `<section class="leit-grp" style="background:${i.bg}"><h2>${esc(i.name)}</h2>${mine.map((n) => row("leit-infra", n.id, CHECK[n.check]?.color, n.name, n.note)).join("")}</section>` : "";
    }).join("")}</div>`;
  }

  function infraPage() {
    if (!infra()?.nodes?.length) return `<p class="leit-card">Noch keine Daten. Sie kommen mit dem nächsten Bericht des Gaming-PCs.</p>`;
    return `<div class="leit-grid"><div class="leit-map">${infraMap()}</div>${infraSide()}</div>${infraLists()}`;
  }

  // ---------- week ----------
  const weeks = () => (st().weeks ? weekCompare(st().weeks) : null);
  function weekPage() {
    const w = weeks();
    if (!w) return `<p class="leit-card">${st().loading ? "Lädt …" : `Noch keine Zahlen. ${esc(st().weekError ?? "")}`}</p>`;
    const max = Math.max(1, ...w.cur.rows.map((r) => r.views)), many = w.cur.rows.length;
    const color = (i) => (many < 4 ? "#0E9AB0" : i < 2 ? "#2F9E6E" : i >= many - 2 ? "#E8743B" : "#0E9AB0");
    const best = w.cur.rows[0], low = w.cur.rows.at(-1), note = st().weeks.note;
    const facts = (r) => [r.keep != null ? `${one(r.keep)} % bleiben` : "", `${one(r.saved)} Mal gespeichert`, `${one(r.shares)} Mal geteilt`].filter(Boolean).join(" · ");
    return `<section class="leit-hero"><div><h2>${esc(headline(w))}</h2><p>${dm(w.cur.from)} bis ${dm(w.cur.to)} gegen ${dm(w.old.from)} bis ${dm(w.old.to)}, Leeside Lab auf Instagram. Die Vorwoche hatte mehr Zeit für Aufrufe, deshalb zählt der Wert nach 24 Stunden am meisten.</p></div>
      <table class="leit-cmp"><thead><tr><th></th><th>vorher</th><th>jetzt</th></tr></thead><tbody>${w.lines.map((l) => `<tr><td>${esc(l.label)}</td><td>${one(l.old, l.digits)}</td><td class="${l.up == null ? "" : l.up ? "up" : "dn"}"><b>${one(l.now, l.digits)}</b>${l.up == null ? "" : `<span aria-label="${l.up ? "besser" : "schlechter"}"> ${l.up ? "▲" : "▼"}</span>`}</td></tr>`).join("")}</tbody></table></section>
      <div class="leit-two"><section class="leit-card"><h2>Vom besten zum schlechtesten Reel</h2>${w.cur.rows.map((r, i) => `<a class="leit-bar" href="${esc(r.permalink ?? "#")}" target="_blank" rel="noopener noreferrer"><b>${esc(cutText(r.title, 70))}</b><b>${one(r.views)}</b><i><u style="width:${Math.max(1, (r.views / max) * 100).toFixed(1)}%;background:${color(i)}"></u></i><small>${dm(zurichDay(r.posted_at))} · ${facts(r)}</small></a>`).join("") || "<p>Noch kein Reel in dieser Woche.</p>"}</section>
      <div>${many > 1 ? `<section class="leit-card good"><h3>Am besten</h3><p><b>${esc(best.title)}</b></p><p>${one(best.views)} Aufrufe, ${facts(best)}</p></section><section class="leit-card bad"><h3>Am schlechtesten</h3><p><b>${esc(low.title)}</b></p><p>${one(low.views)} Aufrufe, ${facts(low)}</p></section>` : ""}
      <section class="leit-card learn"><h3>Was wir daraus lernen${note ? `, Woche ab ${dm(note.week)}` : ""}</h3>${note ? rulesHtml(note.body) : `<p>${st().weeks.notesReady ? "Die erste Auswertung steht noch aus." : "Hier erscheint die Auswertung, sobald die SQL-Datei «reel_rules» in Supabase gelaufen ist."}</p>`}</section></div></div>`;
  }

  // ---------- routines, notes, goal ----------
  function routinesPage() {
    const tag = { du: ["du", "you"], kaputt: ["kaputt", "bad"], aus: ["ausgeschaltet", "off"] };
    return `<div class="leit-card"><h2>Was von selbst läuft</h2>${(data()?.routines ?? []).map((r) => `<div class="leit-rt"><b>${esc(r.when)}</b><div><b>${esc(r.name)}</b><p>${esc(r.text)}</p>${r.last ? `<small>zuletzt ${esc(relTime(r.last))}</small>` : ""}</div><span class="leit-tag ${tag[r.state]?.[1] ?? ""}">${esc(tag[r.state]?.[0] ?? r.state)}</span></div>`).join("") || "<p>Noch keine Daten.</p>"}</div>`;
  }
  function memoryPage() {
    const all = data()?.memory ?? [], s = st(), list = all.filter((m) => !s.kind || m.kind === s.kind);
    const chip = (id, label, n) => `<button data-action="leit-kind" data-value="${id}" aria-pressed="${s.kind === id}">${label} · ${n}</button>`;
    return `<div class="leit-card"><h2>Was Claude sich gemerkt hat</h2><input type="search" class="leit-q" name="leit-q" value="${esc(s.q)}" aria-label="Notizen suchen" placeholder="Suchen, zum Beispiel Hook">
      <div class="leit-chips">${chip("", "Alle", all.length)}${KINDS.map(([id, l]) => chip(id, l, all.filter((m) => m.kind === id).length)).join("")}</div>
      <div class="leit-mem">${list.map((m) => `<div><b>${esc(m.title)}</b><small>${esc(m.text)}</small></div>`).join("")}</div><p class="leit-none" hidden>Keine Notiz gefunden.</p></div>
      <div class="leit-card"><h2>Skills und Helfer</h2><div class="leit-mem">${(data()?.skills ?? []).map((k) => `<div><b>Skill ${esc(k.name)}</b><small>${esc(k.text)} In 14 Tagen ${k.uses} Mal gebraucht.</small></div>`).join("")}${(data()?.helpers ?? []).map((k) => `<div><b>Helfer ${esc(k.name)}</b><small>${esc(k.text)}</small></div>`).join("")}</div></div>`;
  }
  // ---------- learning packages (Christoph 22.12.2026) ----------
  function lernenPage() {
    const l = data()?.lernen;
    if (!l?.items?.length) return `<p class="leit-note">Noch keine Lernpakete gemeldet.</p>`;
    const tag = { "läuft": ["läuft", ""], entwurf: ["Entwurf", "you"], idee: ["Idee", "off"], aus: ["gestrichen", "bad"] };
    const groups = [...new Set(l.items.map((i) => i.group))];
    return `<section class="leit-hero"><div><h2>Lernpakete und Kurse</h2><p>${esc(l.note ?? "")}</p></div></section>
      ${groups.map((g) => `<div class="leit-card"><h2>${esc(g)}</h2>${l.items.filter((i) => i.group === g).map((i) => `<div class="leit-rt"><b>${esc(i.price || "")}</b><div><b>${esc(i.name)}</b><p>${esc(i.stand)}</p><small>${esc([i.next && `Nächster Schritt: ${i.next}`, i.chat && `Chat: ${i.chat}`].filter(Boolean).join(" · "))}</small></div><span class="leit-tag ${tag[i.state]?.[1] ?? ""}">${esc(tag[i.state]?.[0] ?? i.state)}</span></div>`).join("")}</div>`).join("")}`;
  }

  function goalPage() {
    const g = data()?.goal;
    if (!g) return `<p class="leit-card">Noch keine Daten.</p>`;
    const v = (i) => Number(st().goal[i] ?? g.items[i].start);
    const sum = goalSum(g, st().goal);
    return `<section class="leit-hero"><div><h2>CHF ${one(g.target)} im Jahr sind CHF ${one(g.target / 52)} in der Woche</h2><p>Reels allein bringen kein Geld, sie bringen Leute zu den Produkten. Schieb die Regler und schau, was es braucht. Das ist ein Rechner, keine Prognose.</p></div>
      <div><p>Mit den Reglern unten</p><b class="leit-sum">CHF ${one(sum)}</b><div class="leit-meter"><i style="width:${Math.min(100, (sum / g.target) * 100).toFixed(1)}%"></i></div></div></section>
      <div class="leit-card">${g.items.map((it, i) => `<label class="leit-sl"><span><b>${esc(it.name)}</b><small>${esc(it.note)}</small></span><span class="r"><b data-n="${i}">${one(v(i))}</b><small data-m="${i}">CHF ${one(v(i) * it.price)}</small></span><input type="range" name="leit-goal-${i}" data-i="${i}" min="0" max="${it.max}" step="${it.step}" value="${v(i)}"></label>`).join("")}</div>`;
  }

  // ---------- dialog ----------
  function dialog() {
    const g = st().dialog, d = data();
    if (!g) return "";
    let title = "", body = "", hub = HUB[g.hub] ?? HUB.leeside;
    if (g.type === "chat") {
      const c = chats().find((x) => x.id === g.id);
      if (!c) return "";
      hub = HUB[c.group] ?? hub; title = named(c);
      body = `<p>${dot(STATE[c.state].color)}<b>${STATE[c.state].label}</b> <span class="leit-mu">· zuletzt ${esc(relTime(c.at))}</span></p><p>${esc(c.text || "Noch kein Bericht. Er kommt, sobald der Chat seine Runde beendet.")}</p>
        <div class="leit-go"><a class="pc" href="claude://claude.ai/epitaxy/${esc(c.id)}">Chat am PC öffnen</a>${c.web ? `<a class="web" href="https://claude.ai/code/${esc(c.web)}" target="_blank" rel="noopener noreferrer">Chat am Handy öffnen</a>` : ""}</div>`;
    } else if (g.type === "hub") {
      title = hub.name.join(" ");
      body = g.hub === "skills" ? (d?.skills ?? []).map((s, i) => row("leit-skill", i, "", s.name, s.text)).join("") : g.hub === "helpers" ? (d?.helpers ?? []).map((s, i) => row("leit-helper", i, "", s.name, s.text)).join("")
        : (g.hub === "apps" ? appRows() : "") + chats().filter((c) => c.group === g.hub).map(chatRow).join("");
      body ||= "<p>Hier ist gerade nichts.</p>";
    } else if (g.type === "wait") {
      const l = lanes();
      title = "Wartet auf dich"; hub = { c: STATE.wait.color, bg: "#FFF0E8" };
      body = [...l.now, ...l.today].map((t) => row("go", t.href ?? "#", "", t.title, t.sub)).join("") + chats().filter((c) => c.state === "wait").map((c) => row("leit-chat", c.id, STATE.wait.color, named(c), c.text)).join("");
    } else {
      const s = g.type === "skill" ? d?.skills[g.id] : d?.helpers[g.id];
      if (!s) return "";
      hub = g.type === "skill" ? HUB.skills : HUB.helpers; title = s.name;
      body = `<p>${esc(s.text)}</p>${g.type === "skill" ? `<p class="leit-mu">In den letzten 14 Tagen ${s.uses ? `${s.uses} Mal gebraucht` : "nicht gebraucht"}.</p>` : ""}`;
    }
    return `<dialog class="leit-dlg" aria-labelledby="leit-dt"><div class="head" style="background:${hub.bg};border-color:${hub.c}"><h2 id="leit-dt">${esc(title)}</h2><button data-action="leit-close" aria-label="Schliessen">×</button></div><div class="body">${body}</div></dialog>`;
  }

  // ---------- page ----------
  function view() {
    const s = st(), p = s.page;
    const tabs = `<nav class="leit-tabs" aria-label="Ansichten">${PAGES.map(([id, l]) => `<a href="#leitstand${id ? `/${id}` : ""}"${p === id ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>`;
    const needs = p !== "woche";
    const missing = s.snap === undefined ? `<p class="leit-note">Lädt …</p>` : s.error && needs ? `<p class="leit-note hot">${esc(s.error)}</p>`
      : s.snap === null && needs ? `<p class="leit-note hot">Noch nicht eingerichtet: die Datei <code>20261220230000_leitstand.sql</code> in Supabase (QNH Core) ausführen. Danach meldet der Gaming-PC alle 5 Minuten, was die Chats machen.</p>`
        : needs && isStale(s.snap.updated_at) ? `<p class="leit-note hot">Der Gaming-PC hat sich zuletzt ${esc(relTime(s.snap.updated_at))} gemeldet. Die Stände sind so alt.</p>` : "";
    const body = p === "infra" ? infraPage() : p === "woche" ? weekPage() : p === "routinen" ? routinesPage() : p === "gedaechtnis" ? memoryPage() : p === "lernen" ? lernenPage() : p === "ziel" ? goalPage()
      : `<div class="leit-grid"><div class="leit-map">${net()}</div>${side()}</div>${lists()}`;
    return `<div class="leit"><header class="leit-head"><h1>QNH Leitstand</h1>${tabs}<span class="leit-mu">${s.snap?.updated_at ? `Stand ${esc(relTime(s.snap.updated_at))}` : ""}</span></header>${missing}${body}${dialog()}</div>`;
  }

  function open(next) { if (!st().dialog) opener = document.activeElement?.dataset?.value ?? null; st().dialog = next; render(); }
  function close() {
    if (!st().dialog) return;
    st().dialog = null; render();
    if (opener != null) [...document.querySelectorAll(".leit [data-value]")].find((e) => e.dataset.value === opener && e.getClientRects().length)?.focus();
  }
  function onClick(action, el) {
    const v = el.dataset.value;
    if (action === "leit-chat") return open({ type: "chat", id: v });
    if (action === "leit-hub" && v === "memory") { st().kind = ""; location.hash = "#leitstand/gedaechtnis"; return; }
    if (action === "leit-hub") return open({ type: "hub", hub: v });
    if (action === "leit-skill" || action === "leit-helper") return open({ type: action.slice(5), id: Number(v) });
    if (action === "leit-wait") return open({ type: "wait" });
    if (action === "leit-kind") { st().kind = v; if (st().page === "gedaechtnis") render(); else location.hash = "#leitstand/gedaechtnis"; return; }
    if (action === "leit-close") return close();
    if (action === "leit-infra") { st().infraSel = st().infraSel === v ? "" : v; render(); document.querySelector(".leit-side")?.scrollIntoView?.({ block: "nearest" }); return; }
  }

  // after every rebuild of the page: keyboard in the net, search, sliders, dialog
  function afterRender(root) {
    const box = root.querySelector(".leit");
    if (!box || box.dataset.on) return;
    box.dataset.on = "1";
    box.querySelector(".leit-net")?.addEventListener("keydown", (e) => {
      const k = (e.key === "Enter" || e.key === " ") && e.target.closest("[data-action]");
      if (k) { e.preventDefault(); k.dispatchEvent(new MouseEvent("click", { bubbles: true })); }
    });
    const q = box.querySelector(".leit-q");
    const filter = () => {
      const t = st().q.toLowerCase();
      let n = 0;
      for (const el of box.querySelector(".leit-mem").children) { el.hidden = !el.textContent.toLowerCase().includes(t); if (!el.hidden) n++; }
      box.querySelector(".leit-none").hidden = n > 0;
    };
    if (q) { q.addEventListener("input", () => { st().q = q.value; filter(); }); filter(); }
    box.addEventListener("input", (e) => {
      const i = e.target.dataset.i, g = data()?.goal;
      if (i == null || !g) return;
      st().goal[i] = Number(e.target.value);
      try { localStorage.setItem("qnh-goal", JSON.stringify(st().goal)); } catch { /* private window */ }
      const sum = goalSum(g, st().goal);
      box.querySelector(`[data-n="${i}"]`).textContent = one(st().goal[i]);
      box.querySelector(`[data-m="${i}"]`).textContent = `CHF ${one(st().goal[i] * g.items[i].price)}`;
      box.querySelector(".leit-sum").textContent = `CHF ${one(sum)}`;
      box.querySelector(".leit-meter i").style.width = `${Math.min(100, (sum / g.target) * 100)}%`;
    });
    const dlg = box.querySelector(".leit-dlg");
    if (dlg) {
      dlg.showModal();
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); close(); });
      dlg.addEventListener("click", (e) => { if (e.target === dlg) close(); });
    }
  }

  return { PAGES, setPage, load, view, onClick, afterRender };
}
