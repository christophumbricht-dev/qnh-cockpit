// Project page for a project without a database of its own (Dockside, Christoph 1.1.2027): shows the status file the
// project's chat keeps in its folder (docs/projekt-status.md). Read only; every text is escaped.
import { esc, relTime } from "../format.js";
import { loadStatus } from "./data.js";
import { checkStatus, current, daysUntil, gateDone, lastScore, nextGate, planList, scheduleState, scoreNames, timeline } from "./logic.js";

const MS_LABEL = { done: "fertig", next: "als Nächstes", planned: "geplant" };
const shortDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("de-CH", { day: "numeric", month: "numeric" }) : "");
const span = (m) => `${shortDay(m.date)}${m.end && m.end !== m.date ? ` bis ${shortDay(m.end)}` : ""}`;
const pct = (n) => `${Math.max(0, Math.min(100, n)).toFixed(2)}%`;
const STATE_LABEL = { live: "live", next: "als Nächstes", planned: "geplant", done: "abgelöst" };
const swissDay = (d) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "numeric" }) : "");
const todayCH = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Zurich" });
const fmt = (n) => (n === null || n === undefined ? "–" : Number(n).toLocaleString("de-CH"));

export function createProject({ S, render, errorText, id, name }) {
  S.projects ??= {};
  S.projects[id] = { row: undefined, loading: false, error: null };
  const st = () => S.projects[id];

  async function load(force) {
    const s = st();
    if (s.loading || (s.row !== undefined && !force)) return;
    s.loading = true;
    try { s.row = await loadStatus(id); s.error = null; }
    catch (e) { s.row ??= null; s.error = errorText(e); }
    s.loading = false;
    render();
  }

  // the stored data is checked again: the page only ever shows known, cleaned fields
  const status = () => (st().row?.data ? checkStatus(st().row.data).status : null);
  // badge: Christoph's points due within 3 days (or overdue); points without a date only on the page
  const mine = () => (status()?.open ?? []).filter((t) => t.who === "christoph" && t.due && daysUntil(t.due, todayCH()) <= 3);

  function releasesCard(p) {
    const top = current(p.releases);
    const rest = p.releases.filter((r) => !top.includes(r) && r.state !== "done");
    const row = (r) => `<li><div><b>${esc(r.id)}</b> <span class="pill${r.state === "live" ? " proj-live" : r.state === "next" ? " warn-pill" : ""}">${esc(STATE_LABEL[r.state])}</span> ${esc(r.title)}
      ${r.notes.length ? `<ul class="proj-notes">${r.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}</div><span class="muted small">${esc(swissDay(r.date))}</span></li>`;
    if (!p.releases.length) return "";
    return `<section class="card"><h3>Releases</h3><ul class="store-list">${[...top, ...rest].map(row).join("")}</ul></section>`;
  }

  function linksCard(p) {
    if (!p.links.length) return "";
    return `<section class="card"><h3>Links</h3><ul class="store-list">${p.links.map((l) => `<li><div><a class="link" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>${l.note ? `<br><span class="muted small">${esc(l.note)}</span>` : ""}</div></li>`).join("")}</ul></section>`;
  }

  function scheduleCard(p, today) {
    if (!p.schedule.length) return "";
    return `<section class="card"><h3>Zeitplan</h3><ul class="store-list proj-schedule">${p.schedule.map((s) => {
      const state = scheduleState(s, today), n = daysUntil(s.date, today);
      const when = state === "now" ? "läuft" : state === "past" ? "" : n === 1 ? "morgen" : `in ${n} Tagen`;
      return `<li class="${state}"><div><b>${esc(s.title)}</b><br><span class="muted small">${esc(swissDay(s.date))}${s.end ? ` bis ${esc(swissDay(s.end))}` : ""}</span></div><span class="small${state === "now" ? "" : " muted"}">${esc(when)}</span></li>`;
    }).join("")}</ul></section>`;
  }

  function panelCard(p) {
    const rounds = p.panel?.rounds ?? [];
    if (!rounds.length) return "";
    const names = scoreNames(rounds);
    const last = rounds.slice(-8);
    return `<section class="card"><h3>Gremium</h3><p class="muted small">Noten pro Runde, Höchstnote ${esc(fmt(p.panel.scale))}</p>
      <div class="stats-table-wrap"><table class="proj-table"><thead><tr><th>Runde</th>${names.map((n) => `<th>${esc(n)}</th>`).join("")}</tr></thead>
      <tbody>${last.map((r) => `<tr><td>${esc(r.round)}<br><span class="muted small">${esc(swissDay(r.date))}</span></td>${names.map((n) => `<td>${r.scores[n] === undefined ? "" : esc(fmt(r.scores[n]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${last.at(-1).note ? `<p class="small">${esc(last.at(-1).note)}</p>` : ""}</section>`;
  }

  function bugsCard(p) {
    if (!p.bug_classes.length) return "";
    return `<section class="card"><h3>Fehlerklassen</h3><ul class="store-list">${p.bug_classes.map((b) => `<li><div><b>${esc(b.name)}</b>${b.note ? `<br><span class="muted small">${esc(b.note)}</span>` : ""}</div>
      <span class="small">${b.open ? `<b class="proj-open">${esc(fmt(b.open))} offen</b>` : "keine offen"}${b.fixed !== null ? ` · ${esc(fmt(b.fixed))} behoben` : ""}</span></li>`).join("")}</ul></section>`;
  }

  function budgetCard(p) {
    if (!p.budgets.length) return "";
    return `<section class="card"><h3>Verbrauch</h3>${p.budgets.map((b) => {
      const share = b.limit ? Math.min(1, b.used / b.limit) : 0;
      return `<div class="proj-budget"><p class="small"><b>${esc(b.label)}</b>: ${esc(fmt(b.used))}${b.limit ? ` von ${esc(fmt(b.limit))}` : ""} ${esc(b.unit)}${b.period ? ` <span class="muted">· ${esc(b.period)}</span>` : ""}</p>
        ${b.limit ? `<div class="goal-track"><span class="out-budget-fill${share >= 0.8 ? " hot" : ""}" style="width:${Math.round(share * 100)}%"></span></div>` : ""}</div>`;
    }).join("")}</section>`;
  }

  function openCard(p) {
    if (!p.open.length) return "";
    const item = (t) => `<li><div>${esc(t.title)}${t.note ? `<br><span class="muted small">${esc(t.note)}</span>` : ""}</div><span class="muted small">${t.due ? esc(swissDay(t.due)) : ""}</span></li>`;
    const group = (who, label) => { const l = p.open.filter((t) => t.who === who); return l.length ? `<p class="small muted proj-who">${label}</p><ul class="store-list">${l.map(item).join("")}</ul>` : ""; };
    return `<section class="card"><h3>Offene Punkte</h3>${group("christoph", "Für dich")}${group("claude", "Für Claude")}</section>`;
  }

  // plan on a wide screen: draft 1 (timeline with gates, one card of criteria per gate)
  function planDesk(p, today) {
    const t = timeline(p.milestones, p.gates, today);
    const r = live();
    const bars = t.rows.map((m) => `<div class="pl-row"><span class="pl-label small" title="${esc(m.title)}">${esc(m.title)}</span>
      <div class="pl-track"><span class="pl-bar ${esc(m.state)}" style="left:${pct(m.left)};width:${pct(m.width)}" title="${esc(`${m.title} · ${span(m)} · ${MS_LABEL[m.state]}`)}"></span></div></div>`).join("");
    const over = `<div class="pl-over">${t.ticks.map((k) => `<span class="pl-tick mono small muted" style="left:${pct(k.left)}">${esc(shortDay(k.date))}</span>`).join("")}
      ${t.gates.map((g) => `<span class="pl-gate" style="left:${pct(g.left)}"><span class="pill pl-gate-pill">${esc(g.id)} ${esc(g.title)}</span></span>`).join("")}
      <span class="pl-today" style="left:${pct(t.today)}"><span class="mono small">heute</span></span></div>`;
    const cards = p.gates.map((g) => `<section class="card pl-gatecard"><div class="pl-gatehead"><h3>${esc(g.id)} · ${esc(g.title)}</h3><span class="mono small muted">${g.date ? esc(shortDay(g.date)) : "offen"}</span></div>
      <ul class="pl-crit">${g.criteria.map((c) => `<li class="${c.done ? "done" : ""}"><span aria-hidden="true">${c.done ? "✓" : "○"}</span> ${esc(c.text)}<span class="sr-only">${c.done ? " (erfüllt)" : " (offen)"}</span></li>`).join("")}</ul></section>`).join("");
    return `<div class="pl-desk"><div class="pl-head"><h3>Plan</h3>${r ? `<span class="pill proj-live">${esc(r.id)} live</span>` : ""}</div>
      <section class="card pl-chart">${p.milestones.length ? `<div class="pl-body">${over}${bars}</div>` : `<p class="muted small">Noch keine Meilensteine.</p>`}</section>
      ${cards ? `<div class="pl-gates">${cards}</div>` : ""}</div>`;
  }

  // plan on the phone: draft 5 (three numbers, waiting for Christoph, vertical timeline)
  function planPhone(p, today) {
    const r = live(), g = nextGate(p.gates, today), score = lastScore(p.panel);
    const n = g ? daysUntil(g.date, today) : null;
    const kpi = (label, value) => `<div class="card pl-kpi"><span class="mono small muted">${esc(label)}</span><b>${esc(value)}</b></div>`;
    const kpis = `<div class="pl-kpis">${kpi("Live", r ? r.id : "–")}${kpi(g ? `Bis ${g.id}` : "Nächstes Gate", g ? (n === 0 ? "heute" : n === 1 ? "1 Tag" : `${n} Tage`) : "–")}${kpi("Gremium", score === null ? "–" : fmt(score))}</div>`;
    const mineAll = p.open.filter((t) => t.who === "christoph");
    const wait = mineAll.length ? `<section class="card pl-wait"><h3>Wartet auf dich · ${mineAll.length}</h3><ul class="store-list">${mineAll.slice(0, 3).map((t) => `<li><span>${esc(t.title)}</span><span class="mono small muted">${esc(t.due ? shortDay(t.due) : t.note.length <= 12 ? t.note : "")}</span></li>`).join("")}</ul>
      ${mineAll.length > 3 ? `<p class="small muted">und ${mineAll.length - 3} weitere</p>` : ""}</section>` : "";
    const items = planList(p.milestones, p.gates).map((x) => x.kind === "gate"
      ? `<li class="pl-v pl-vgate"><span class="pl-mark diamond" aria-hidden="true"></span><div class="pl-gatebox"><span class="mono small">GATE ${esc(x.id)} · ${x.date ? esc(shortDay(x.date)) : "Datum offen"}</span><b>${esc(x.title)}</b>
          <span class="small">${gateDone(x)} von ${x.criteria.length} erfüllt${(() => { const c = x.criteria.find((c) => !c.done); return c ? ` · ${esc(c.text)}` : ""; })()}</span></div></li>`
      : `<li class="pl-v"><span class="pl-mark dot ${esc(x.state)}" aria-hidden="true"></span><div class="pl-vbody"><div class="pl-vtop"><b>${esc(x.title)}</b><span class="pill pl-${esc(x.state)}">${esc(MS_LABEL[x.state])}</span></div><span class="mono small muted">${esc(span(x))}</span></div></li>`).join("");
    return `<div class="pl-phone"><h3>Plan</h3>${kpis}${wait}${items ? `<ol class="pl-vlist">${items}</ol>` : ""}</div>`;
  }

  function view() {
    const s = st();
    if (s.row === undefined) return `<p class="muted loading">Lädt …</p>`;
    if (s.error && !s.row) return `<p class="error">${esc(s.error)}</p>`;
    const p = status();
    if (!p) return `<p class="note">Noch kein Stand von ${esc(name)}. Der Chat des Projekts pflegt <code>docs/cockpit-status.json</code> in seinem Ordner, der Gaming-PC lädt sie alle 5 Minuten hoch (docs/projekt-status.md).</p>`;
    const today = todayCH();
    const old = Date.now() - Date.parse(p.updated_at) > 3 * 864e5;
    return `<p class="muted small${old ? " proj-old" : ""}">Stand ${esc(relTime(p.updated_at))}${old ? " · älter als 3 Tage" : ""}</p>
      ${p.summary ? `<p class="proj-summary">${esc(p.summary)}</p>` : ""}
      ${p.milestones.length || p.gates.length ? `${planDesk(p, today)}${planPhone(p, today)}` : ""}
      <div class="proj-grid">${releasesCard(p)}${p.milestones.length ? "" : scheduleCard(p, today)}${openCard(p)}${linksCard(p)}${panelCard(p)}${bugsCard(p)}${budgetCard(p)}</div>`;
  }

  const live = () => current(status()?.releases ?? []).find((r) => r.state === "live");
  const cardLine = () => { const r = live(); return r ? `${r.id} live${r.title ? `: ${r.title}` : ""}` : ""; };
  return { load, view, badge: () => mine().length, todos: () => [], cardLine, focus: () => {}, onClick: () => {}, onSubmit: () => {}, onInput: () => false };
}
