// Tab «Nutzer» of an app (group Übersicht): sortable list of pilots, detail on click. Data from the app's Edge Function
// admin-pilots (op users / user), admins only. Names are the pilots' own data: always escaped.
import { esc, num, relTime } from "../format.js";
import * as api from "../api.js";
import { COLUMNS, PLATFORM, USERS_LIVE, activeWithin, nextSort, platformCounts, sortUsers } from "./logic.js";

const day = (t) => (t ? new Date(t).toLocaleDateString("de-CH", { day: "numeric", month: "numeric", year: "2-digit" }) : "–");
const monthLabel = (m) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("de-CH", { month: "short" });
const FEATURES = [["logbook", "Flugbuch (Flüge)"], ["challenges", "Challenges erreicht"], ["photos", "Fotos"], ["clubs", "Vereine"], ["wingmen", "Wingmen"]];

export const usersShown = () => USERS_LIVE || api.DEMO;

export function createUsers({ S, render, errorText, appById }) {
  S.users_ = {};
  const st = (a) => (S.users_[a.id] ??= { value: null, loading: false, error: null, sort: { key: "last_active", dir: "desc" }, open: null, detail: {} });

  async function load(a, force = false) {
    const u = st(a);
    if (u.loading || (u.value && !force)) return;
    u.loading = true;
    try { u.value = await api.appUsers(a); u.error = null; } catch (e) { u.error = e; }
    u.loading = false;
    render();
  }

  async function openUser(a, id) {
    const u = st(a);
    u.open = id;
    render();
    if (u.detail[id]?.value) return;
    u.detail[id] = { value: null, error: null };
    try { u.detail[id].value = await api.appUser(a, id); } catch (e) { u.detail[id].error = e; }
    render();
  }

  function detailView(a, u) {
    const d = u.detail[u.open];
    const back = `<button class="btn ghost" data-action="users-back" data-app="${esc(a.id)}">‹ Alle Nutzer</button>`;
    if (!d || (!d.value && !d.error)) return `${back}<p class="muted loading">Lädt …</p>`;
    if (d.error) return `${back}<p class="error">${esc(errorText(d.error))}</p>`;
    const x = d.value;
    if (!x) return `${back}<p class="note">Diesen Nutzer zeigt die Übersicht nicht (Testkonto, gesperrt oder widersprochen).</p>`;
    const max = Math.max(1, ...x.months.map((m) => m.flights));
    const bars = `<div class="us-months">${x.months.map((m) => `<div class="us-month" title="${esc(`${monthLabel(m.month)}: ${m.flights} Flüge, ${m.hours} h`)}"><span class="us-bar" style="height:${Math.round((m.flights / max) * 100)}%"></span><span class="mono small muted">${esc(monthLabel(m.month))}</span><span class="small">${m.flights || ""}</span></div>`).join("")}</div>`;
    const kv = (k, v) => `<div class="us-kv"><span class="tile-label">${esc(k)}</span><b>${esc(v)}</b></div>`;
    return `${back}
      <section class="card"><h2>${esc(x.name)}</h2><p class="muted small">${esc(PLATFORM[x.platform] ?? x.platform)}${x.home ? ` · Heimatplatz ${esc(x.home)}` : ""} · angemeldet ${esc(day(x.created_at))} · zuletzt aktiv ${x.last_active ? esc(relTime(x.last_active)) : "–"}</p>
        <div class="us-kvs">${kv("Flüge", num(x.flights))}${kv("Stunden", num(x.hours))}${kv("Letzter Flug", day(x.last_flight))}${kv("Flugzeuge", num(x.aircraft))}${kv("Vereine", num(x.clubs))}${kv("Wingmen", num(x.wingmen))}</div></section>
      <div class="us-grid">
        <section class="card"><h3>Flüge pro Monat</h3>${bars}</section>
        <section class="card"><h3>Flugplätze</h3>${x.airfields.length ? `<ul class="store-list">${x.airfields.map((f) => `<li><span class="mono">${esc(f.icao)}</span><span class="muted small">${num(f.flights)} ${f.flights === 1 ? "Flug" : "Flüge"}</span></li>`).join("")}</ul>` : `<p class="muted small">Noch keine Flüge.</p>`}</section>
        <section class="card"><h3>Genutzte Funktionen</h3><ul class="store-list">${FEATURES.map(([k, l]) => `<li><span>${esc(l)}</span><b>${num(x.features[k] ?? 0)}</b></li>`).join("")}</ul></section>
        <section class="card"><h3>Feedback</h3>${x.feedback_list.length ? `<ul class="store-list">${x.feedback_list.map((f) => `<li><div>${esc(f.text)}<br><span class="muted small">${esc(day(f.created_at))}${f.app_version ? ` · ${esc(f.app_version)}` : ""}</span></div></li>`).join("")}</ul>` : `<p class="muted small">Kein Feedback.</p>`}</section>
      </div>
      <p class="hint">Ohne GPS-Spuren, Nachrichten und E-Mail-Adressen (Datenschutz «Nutzungsstatistik»).</p>`;
  }

  function view(a) {
    const u = st(a);
    if (u.error && !u.value) return `<p class="error">${esc(errorText(u.error))}</p>`;
    if (!u.value) return `<p class="muted loading">Lädt …</p>`;
    if (u.open) return detailView(a, u);
    const rows = sortUsers(u.value, u.sort.key, u.sort.dir);
    const pc = platformCounts(rows);
    const head = COLUMNS.map((c) => `<th class="${c.kind === "num" ? "num" : ""}"><button class="us-sort${u.sort.key === c.key ? " on" : ""}" data-action="users-sort" data-app="${esc(a.id)}" data-key="${c.key}" aria-label="Nach ${esc(c.label)} sortieren">${esc(c.label)}${u.sort.key === c.key ? (u.sort.dir === "asc" ? " ▲" : " ▼") : ""}</button></th>`).join("");
    const cell = (r, c) => {
      const v = r[c.key];
      if (c.key === "name") return `<td><button class="link us-name" data-action="users-open" data-app="${esc(a.id)}" data-id="${esc(r.id)}">${esc(v)}</button></td>`;
      if (c.key === "platform") return `<td class="muted">${esc(PLATFORM[v] ?? v)}</td>`;
      if (c.key === "last_active") return `<td title="${esc(day(v))}">${v ? esc(relTime(v)) : "–"}</td>`;
      if (c.kind === "date") return `<td>${esc(day(v))}</td>`;
      return `<td class="num">${num(v)}</td>`;
    };
    return `<div class="kpis us-kpis">
        <div class="tile"><span class="tile-label">Nutzer</span><span class="tile-num">${num(rows.length)}</span><span class="tile-sub">ohne Testkonten und gesperrte</span></div>
        <div class="tile"><span class="tile-label">Aktiv (7 Tage)</span><span class="tile-num">${num(activeWithin(rows, 7))}</span><span class="tile-sub">30 Tage: ${num(activeWithin(rows, 30))}</span></div>
        <div class="tile"><span class="tile-label">iPhone / Android</span><span class="tile-num">${num(pc.iphone + pc.beide)} / ${num(pc.android + pc.beide)}</span><span class="tile-sub">${num(pc.unbekannt)} unbekannt</span></div>
      </div>
      ${!USERS_LIVE ? `<p class="note">Beispieldaten. Die echte Übersicht geht an, wenn das erste App-Update mit dem neuen Datenschutz-Absatz erscheint.</p>` : ""}
      <section class="card"><div class="stats-table-wrap"><table class="us-table"><thead><tr>${head}</tr></thead>
        <tbody>${rows.map((r) => `<tr>${COLUMNS.map((c) => cell(r, c)).join("")}</tr>`).join("")}</tbody></table></div>
        <p class="hint">Klick auf einen Namen für mehr. Zuletzt aktiv = neueste Spur (Anmeldung, Flug, App geöffnet, Foto, Challenge, Feedback). Gerät aus den Push-Tokens, «unbekannt» ohne Mitteilungen.</p></section>`;
  }

  function onClick(action, el) {
    const a = appById(el.dataset.app);
    if (!a) return;
    const u = st(a);
    if (action === "users-sort") { u.sort = nextSort(u.sort, el.dataset.key); return render(); }
    if (action === "users-back") { u.open = null; return render(); }
    if (action === "users-open") return openUser(a, el.dataset.id);
  }

  return { load, view, onClick };
}
