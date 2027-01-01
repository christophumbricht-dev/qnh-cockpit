// Project page for a project without a database of its own (Dockside, Christoph 1.1.2027): shows the status file the
// project's chat keeps in its folder (docs/projekt-status.md). Read only; every text is escaped.
import { esc, relTime } from "../format.js";
import { loadStatus } from "./data.js";
import { checkStatus, current, daysUntil, scheduleState, scoreNames } from "./logic.js";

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
      <div class="proj-grid">${releasesCard(p)}${scheduleCard(p, today)}${openCard(p)}${linksCard(p)}${panelCard(p)}${bugsCard(p)}${budgetCard(p)}</div>`;
  }

  const live = () => current(status()?.releases ?? []).find((r) => r.state === "live");
  const cardLine = () => { const r = live(); return r ? `${r.id} live${r.title ? `: ${r.title}` : ""}` : ""; };
  return { load, view, badge: () => mine().length, todos: () => [], cardLine, focus: () => {}, onClick: () => {}, onSubmit: () => {}, onInput: () => false };
}
