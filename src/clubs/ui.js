// Project page «CluPdraft» (Christoph 29.12.2026: unlock new clubs in the cockpit). Clubs sign up on updraft.setqnh.ch
// and wait with active = false (no AI, no Instagram) until Christoph taps «Freischalten» here.
// Same function as the tab «QNH» of the app (pendingCard in 02_Apps/KMU-Social/app/src/main.js), which stays as fallback.
// Also (same day, «ja, beides bauen»): what does not work for a club (faults) and the AI costs of this month.
import { esc, relTime } from "../format.js";
import { usd } from "../social/outreach.js";
import { loadClubs, setActive } from "./data.js";
import { APP_URL, BUDGET_WARN, igHandle, budgetOf, cardLine, emailsOf, faults, instagramLine, monthStart, monthTotal, profileText, spentBy, split, waitingCount, withActive } from "./logic.js";

export function createClubs({ S, render, toast, errorText }) {
  S.clubs = { rows: undefined, emails: {}, emailError: null, posts: [], usage: [], extraError: null, loading: false, error: null, busy: null };
  const st = () => S.clubs;

  async function load(force) {
    const s = st();
    if (s.loading || (s.rows !== undefined && !force)) return;
    s.loading = true;
    try { Object.assign(s, await loadClubs()); s.error = null; }
    catch (e) { s.rows ??= null; s.error = e.code === "42P01" || /kmu_tenants/.test(e.message) ? "missing" : errorText(e); }
    s.loading = false;
    render();
  }

  const spent = () => spentBy(st().usage, monthStart());
  const allFaults = () => faults(st().rows, st().posts, spent());
  const badge = () => waitingCount(st().rows) + allFaults().filter((f) => f.urgent).length;
  const mails = (t) => { const m = emailsOf(st().emails, t.id); return m.length ? m.join(", ") : st().emailError ? "E-Mail nicht geladen" : "keine Person"; };
  const btn = (t, on, label, cls = "") => `<button class="btn${cls}" data-action="clubs-set" data-id="${esc(t.id)}" data-value="${on ? "1" : "0"}"${st().busy === t.id ? " disabled" : ""}>${esc(label)}</button>`;

  function waitingItem(t) {
    const angebot = profileText(t, "angebot"), ort = profileText(t, "ort", 80);
    return `<article class="item">
      <div class="meta"><b>${esc(t.name)}</b><span class="pill warn-pill">wartet</span><span>angemeldet ${relTime(t.created_at)}</span></div>
      <p class="small">${esc(mails(t))}</p>
      ${angebot ? `<p class="text">${esc(angebot)}</p>` : `<p class="small muted">Hat den Verein noch nicht beschrieben.</p>`}
      ${ort ? `<p class="small muted">Ort: ${esc(ort)}</p>` : ""}
      ${igLine(t)}
      <div class="actions">${btn(t, true, "Freischalten")}</div>
    </article>`;
  }

  // the account for the tester invite in the Meta app (chat 67, 29.12.2026); a club can type anything, so only a clean name is linked
  function igLine(t) {
    const h = igHandle(t), raw = profileText(t, "instagram", 60);
    if (h) return `<p class="small">Instagram: <a class="link" href="https://www.instagram.com/${esc(h)}/" target="_blank" rel="noopener">@${esc(h)}</a> <span class="muted">· für die Tester-Einladung in der Meta-App</span></p>`;
    return `<p class="small muted">Instagram: ${raw ? `«${esc(raw)}» (kein gültiger Name)` : "noch nicht angegeben"}</p>`;
  }

  // «KI diesen Monat: 0.42 USD von 3.00 USD» with a small bar
  function costLine(t, sp) {
    const b = budgetOf(t, sp);
    if (!b.budget && !b.spent) return "";
    const pct = Math.min(100, Math.round(b.share * 100));
    return `<div class="clubs-cost"><span class="small muted">KI diesen Monat: <b>${esc(usd(b.spent))}</b>${b.budget ? ` von ${esc(usd(b.budget))}` : ""}</span>
      ${b.budget ? `<div class="goal-track"><span class="out-budget-fill${b.share >= BUDGET_WARN ? " hot" : ""}" style="width:${pct}%"></span></div>` : ""}</div>`;
  }

  function activeItem(t, sp) {
    const ort = profileText(t, "ort", 80);
    return `<article class="item">
      <div class="meta"><b>${esc(t.name)}</b><span${t.ig_user_id ? "" : ' class="warn"'}>${esc(instagramLine(t))}</span>${ort ? `<span>${esc(ort)}</span>` : ""}<span>seit ${relTime(t.created_at)}</span></div>
      <p class="small muted">${esc(mails(t))}</p>
      ${costLine(t, sp)}
      <div class="actions">${btn(t, false, "Sperren", " ghost")}</div>
    </article>`;
  }

  function blockedItem(t) {
    return `<article class="item">
      <div class="meta"><b>${esc(t.name)}</b><span class="pill">gesperrt</span>${t.ig_username ? `<span>@${esc(t.ig_username)}</span>` : ""}</div>
      <p class="small muted">${esc(mails(t))}</p>
      <div class="actions">${btn(t, true, "Wieder freischalten", " ghost")}</div>
    </article>`;
  }

  function faultItem(f) {
    return `<article class="item">
      <div class="meta"><b>${esc(f.title)}</b>${f.urgent ? `<span class="pill warn-pill">dringend</span>` : ""}</div>
      <p class="small muted">${esc(f.sub)}</p>
    </article>`;
  }

  function view() {
    const s = st();
    const link = `<p class="small muted">Die App: <a class="link" href="${APP_URL}" target="_blank" rel="noopener">updraft.setqnh.ch</a> (dort im Reiter «QNH» gibt es dasselbe).</p>`;
    if (s.error === "missing") return `<section class="card calm-card"><div><h2>Noch nicht eingerichtet</h2><p class="muted">Die Tabelle der Vereine fehlt in QNH Core.</p>${link}</div></section>`;
    if (s.rows === undefined) return `<p class="muted loading">Lädt …</p>`;
    if (s.rows === null) return `<p class="note">${esc(s.error ?? "Die Vereine lassen sich nicht laden.")}</p>${link}`;
    const { waiting, active, blocked } = split(s.rows);
    const sp = spent(), fl = allFaults(), total = monthTotal(s.rows, sp);
    return `<div class="clubs-page">${s.emailError ? `<p class="note">E-Mails nicht geladen: ${esc(s.emailError)}</p>` : ""}
      ${s.extraError ? `<p class="note">Störungen und Kosten nicht ganz geladen: ${esc(s.extraError)}</p>` : ""}
      ${fl.length ? `<h2 class="section-title">Klappt nicht · ${fl.length}</h2>${fl.map(faultItem).join("")}` : ""}
      <h2 class="section-title">Warten auf Freischaltung${waiting.length ? ` · ${waiting.length}` : ""}</h2>
      ${waiting.length ? waiting.map(waitingItem).join("") : `<p class="empty muted">Niemand wartet auf eine Freischaltung.</p>`}
      <p class="small muted">Freigeschaltete Vereine können die KI nutzen und Instagram verbinden. Für Instagram brauchen sie bis zur Meta-Prüfung die Tester-Rolle in der Meta-App. Vor der Freischaltung darf ein Verein höchstens 30 Dateien hochladen.</p>
      <h2 class="section-title">Aktive Vereine · ${active.length}</h2>
      ${active.length ? active.map((t) => activeItem(t, sp)).join("") : `<p class="empty muted">Noch kein aktiver Verein.</p>`}
      ${blocked.length ? `<h2 class="section-title">Gesperrt · ${blocked.length}</h2>${blocked.map(blockedItem).join("")}` : ""}
      <p class="small muted">KI-Kosten aller Vereine in diesem Monat: <b>${esc(usd(total.usd))}</b>. Das Budget zählt ab dem Ersten des Monats, ein Verein mit aufgebrauchtem Budget bekommt bis Monatsende keine KI-Texte mehr.</p>
      ${link}</div>`;
  }

  // Finanzen → «API-Verbrauch»: the AI costs of all clubs this month (null while nothing is loaded)
  function apiCard() {
    const s = st();
    if (!s.rows) return "";
    const total = monthTotal(s.rows, spent());
    const pct = total.budget ? Math.min(100, Math.round((total.usd / total.budget) * 100)) : 0;
    return `<div class="card fin-api">
      <div class="fin-api-head"><span><b>CluPdraft</b><span class="muted small"> · KI-Texte der Vereine, Anthropic</span></span><a class="link small" href="#clupdraft">Vereine</a></div>
      <div class="fin-api-now"><span class="muted small">diesen Monat</span><b class="mono-num">${esc(usd(total.usd))}</b><span class="muted small">${total.budget ? `von ${esc(usd(total.budget))} Budget aller aktiven Vereine · ` : ""}${total.clubs} ${total.clubs === 1 ? "Verein" : "Vereine"} mit Kosten</span></div>
      ${total.budget ? `<div class="goal-track"><span class="out-budget-fill${pct >= 90 ? " hot" : ""}" style="width:${pct}%"></span></div>` : ""}
      <p class="muted small">Gezählt ab dem Ersten des Monats (UTC), wie das Budget in der App. Die Test-Website setqnh.ch/clupdraft ist nicht dabei.</p>
    </div>`;
  }

  async function onClick(action, el) {
    const s = st(), id = el.dataset.id;
    if (action !== "clubs-set" || !id) return;
    const t = (s.rows ?? []).find((x) => x.id === id);
    if (!t) return;
    const on = el.dataset.value === "1";
    if (!on && !confirm(`«${t.name}» sperren? Der Verein kann dann weder die KI nutzen noch auf Instagram posten, bis du ihn wieder freischaltest.`)) return;
    s.busy = id; render();
    try {
      await setActive(id, on);
      s.rows = withActive(s.rows, id, on);
      toast(on ? `«${t.name}» freigeschaltet.` : `«${t.name}» gesperrt.`);
    } catch (e) { toast(errorText(e)); }
    s.busy = null;
    render();
  }

  // «Für dich» shows only urgent rows: a club waiting to be unlocked, and what does not work right now
  function todos(a) {
    const n = waitingCount(st().rows), out = [];
    if (n) out.push({ app: a, tone: "info", lane: "now", urgent: true, waits: true, n, label: `${n} ${n === 1 ? "Verein wartet" : "Vereine warten"} auf Freischaltung`, href: `#${a.id}` });
    for (const f of allFaults().filter((x) => x.urgent)) out.push({ app: a, tone: "alert", lane: "now", urgent: true, waits: true, label: f.title, href: `#${a.id}` });
    return out;
  }

  return { load, view, badge, todos, apiCard, cardLine: () => cardLine(st().rows), focus: () => {}, onClick, onSubmit: () => {}, onInput: () => false };
}
