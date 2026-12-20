// Social → «Reel-Labor» (Christoph 19.12.2026, Ziel 1 Million Aufrufe pro Reel): where our reels stand, what our best
// reels do differently, what stands out at the watched Instagram accounts, and the lessons with their status.
// Numbers only from our own statistics and the public numbers of other accounts (read only); we copy nothing.
import { esc, num, relTime } from "../format.js";
import * as data from "./data.js";
import { fmtViews } from "./competitors.js";
import { rulesHtml } from "./rules.js";
import { bestVsWeak, commentTargets, COMMENTS_PER_DAY, goalSummary, GOAL, igStandouts, LESSON_SOURCE, LESSON_STATUS, ourReels, parseIgHandle } from "./lab.js";

const firstLine = (t, max = 90) => { const l = String(t ?? "").split("\n")[0].trim(); return l.length > max ? `${l.slice(0, max - 1)}…` : l; };
const fmt1 = (x) => (x == null ? "–" : x.toLocaleString("de-CH", { maximumFractionDigits: x >= 100 ? 0 : 1 }));

export function createLab({ S, render, toast, errorText, youtube }) {
  S.social.lab = { value: undefined, loading: false, input: "", note: "", running: false, filter: "offen", rule: null, ruleText: {}, targets: null, tokenEnds: null, youtube: false };
  const st = () => S.social.lab;

  async function load(force = false) {
    const s = st();
    if (s.loading || (s.value !== undefined && !force)) return;
    s.loading = true;
    const [lab, targets, tokenEnds] = await Promise.allSettled([data.loadLab(), data.loadCommentTargets(), data.metaTokenExpiry()]);
    if (lab.status === "rejected") toast(errorText(lab.reason));
    s.value = lab.value ?? null;
    s.targets = targets.value ?? null;
    s.tokenEnds = tokenEnds.value ?? null;
    s.loading = false;
    render();
  }

  function view() {
    const s = st();
    if (s.value === undefined) { load(); return `<p class="muted">Lade Reel-Labor …</p>`; }
    if (!s.value) {
      return `<section class="card"><h2>Reel-Labor</h2>
        <p class="note">Noch nicht eingerichtet: Migration <code>20261219100000_reel_lab.sql</code> einspielen.</p>
        ${data.labError ? `<p class="note small">Antwort der Datenbank: <code>${esc(data.labError)}</code></p>` : ""}</section>`;
    }
    const reels = ourReels(s.value.reels);
    return commentCard() + goalCard(reels) + rulesCard() + compareCard(reels) + ourCard(reels) + standoutCard() + lessonsCard() + channelsCard() + youtubeCard();
  }

  // replaces the old tab «Bei anderen» (Christoph 20.12.2026): no AI, he opens the reel and comments by hand
  function commentCard() {
    const t = st().targets;
    if (!t) return "";
    const { list, doneToday, done30 } = commentTargets(t);
    const rows = list.map((v) => `<li><div><b>${esc(firstLine(v.title) || "Neuer Beitrag")}</b>
        <span class="muted small">${esc(v.handle)}${v.subscribers ? ` · ${esc(fmtViews(v.subscribers))} Follower` : ""} · ${esc(relTime(v.published_at))}</span></div>
        <div class="lab-talk-acts"><a class="btn small-btn" href="${esc(v.permalink)}" target="_blank" rel="noopener noreferrer">Öffnen</a>
          ${t.log ? `<button class="btn ghost small-btn" data-action="soc-lab-talk" data-id="${esc(v.video_id)}" data-value="done">Kommentiert ✓</button>
          <button class="link" data-action="soc-lab-talk" data-id="${esc(v.video_id)}" data-value="skipped">Weglassen</button>` : ""}</div></li>`).join("");
    const empty = doneToday >= COMMENTS_PER_DAY ? "Für heute ist das erledigt." : "Gerade gibt es keinen neuen Beitrag, bei dem es sich lohnt.";
    return `<section class="card"><h2>Heute kommentieren</h2>
      <p class="muted small">Neue Beiträge der grossen Kanäle, höchstens ${COMMENTS_PER_DAY} pro Tag. Schreib etwas, das im Reel fehlt, oder stell eine echte Frage. Keine Links, nicht nur Emojis.</p>
      ${rows ? `<ol class="lab-talk">${rows}</ol>` : `<p class="note small">${empty}</p>`}
      <p class="muted small">${t.log ? `${num(done30)} ${done30 === 1 ? "Kommentar" : "Kommentare"} in 30 Tagen. ` : "Zum Abhaken fehlt noch die Migration <code>20261220200000_reel_rules.sql</code>. "}Test: erste zwei Wochen im Januar. Bringt es nichts, kommt der Block weg.</p></section>`;
  }

  // the YouTube channels, formerly the tab «Konkurrenz»; loaded only when opened
  function youtubeCard() {
    const on = st().youtube;
    return `<section class="card"><div class="kon-head-row"><h3>YouTube-Konkurrenz</h3>
      <button class="btn ghost" data-action="soc-lab-youtube" aria-expanded="${on}">${on ? "Schliessen" : "Anzeigen"}</button></div></section>${on ? youtube() : ""}`;
  }

  function goalCard(reels) {
    const g = goalSummary(reels);
    const pct = (g.share * 100).toLocaleString("de-CH", { maximumFractionDigits: 1 });
    const steps = g.steps.map((x) => `<li class="${x.reels ? "lab-step on" : "lab-step"}"><b>${esc(fmtViews(x.at))}</b><span class="muted small">${x.reels ? `${num(x.reels)} ${x.reels === 1 ? "Reel" : "Reels"}` : "noch keins"}</span></li>`).join("");
    return `<section class="card lab-goal"><h2>Ziel: ${esc(fmtViews(GOAL))} Aufrufe pro Reel</h2>
      <p class="muted small">Unsere Instagram-Reels mit ihren neusten Zahlen (Statistik der letzten Tage).</p>
      <div class="lab-big"><div><span class="muted small">Bestes Reel</span><b>${g.best ? esc(fmtViews(g.best.views)) : "–"}</b>
        ${g.best ? `<a class="small" href="${esc(g.best.permalink ?? "#")}" target="_blank" rel="noopener noreferrer">${esc(firstLine(g.best.caption, 60))}</a>` : ""}</div>
        <div><span class="muted small">Übliches Reel (Median)</span><b>${g.median != null ? esc(fmtViews(g.median)) : "–"}</b><span class="muted small">${num(g.count)} Reels älter als 3 Tage</span></div></div>
      <div class="lab-bar" role="img" aria-label="Bestes Reel: ${pct} Prozent des Ziels"><span style="width:${Math.max(0.5, g.share * 100)}%"></span></div>
      <p class="muted small">Bestes Reel: ${pct} % des Ziels.</p>
      <ol class="lab-steps">${steps}</ol></section>`;
  }

  // the current rules, a copy of the files in 03_Social (npm run social -- regeln)
  function rulesCard() {
    const s = st();
    const rules = s.value.rules;
    if (!rules?.length) {
      return `<section class="card"><h3>Aktuelle Reel-Regeln</h3><p class="note small">${rules ? "Noch keine Regeln übertragen." : "Noch nicht eingerichtet: Migration <code>20261220200000_reel_rules.sql</code> einspielen."}</p></section>`;
    }
    const short = rules.find((r) => r.slug === "kurz");
    const more = rules.filter((r) => r.slug !== "kurz");
    const btns = more.map((r) => `<button class="btn ghost small-btn" data-action="soc-lab-rule" data-value="${esc(r.slug)}" aria-expanded="${s.rule === r.slug}">${esc(r.title)}</button>`).join("");
    const open = more.find((r) => r.slug === s.rule);
    const text = open ? s.ruleText[open.slug] : null;
    return `<section class="card"><h3>Aktuelle Reel-Regeln</h3>
      ${short ? `<p class="muted small">${esc(short.title)} · Stand ${esc(relTime(short.updated_at))}</p><div class="lab-rules">${rulesHtml(s.value.rulesShort)}</div>` : ""}
      <div class="lab-rule-btns">${btns}</div>
      ${open ? `<div class="lab-rules lab-rules-long" tabindex="0" role="region" aria-label="${esc(open.title)}"><p class="muted small">Stand ${esc(relTime(open.updated_at))}</p>${text == null ? `<p class="muted">Lade …</p>` : rulesHtml(text)}</div>` : ""}</section>`;
  }

  function compareCard(reels) {
    const c = bestVsWeak(reels);
    if (!c) return `<section class="card"><h3>Was unsere besten Reels anders machen</h3><p class="note small">Braucht mindestens 8 Reels, die älter als 3 Tage sind.</p></section>`;
    const rows = c.rows.map((r) => `<tr><td>${esc(r.label)}<br><span class="muted small">besser: ${esc(r.better)}</span></td><td class="num"><b>${esc(fmt1(r.top))}</b></td><td class="num">${esc(fmt1(r.low))}</td></tr>`).join("");
    return `<section class="card"><h3>Was unsere besten Reels anders machen</h3>
      <p class="muted small">Median der besten ${num(c.size)} gegen die schwächsten ${num(c.size)} Reels.</p>
      <div class="table-wrap"><table class="kon-table"><thead><tr><th></th><th class="num">Beste</th><th class="num">Schwächste</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }

  function ourCard(reels) {
    const top = reels.slice(0, 10).map((r) => `<li><a href="${esc(r.permalink ?? "#")}" target="_blank" rel="noopener noreferrer"><b>${esc(firstLine(r.caption))}</b></a>
      <span class="muted small">${esc(fmtViews(r.views))} Aufrufe · weggewischt ${esc(fmt1(r.skip))} % · ${esc(fmt1(r.sharesK))} geteilt und ${esc(fmt1(r.savedK))} gespeichert pro 1000 · ${esc(relTime(r.posted_at))}</span></li>`).join("");
    return `<section class="card"><h3>Unsere 10 stärksten Reels</h3>${top ? `<ol class="lab-list">${top}</ol>` : `<p class="note small">Noch keine Zahlen.</p>`}</section>`;
  }

  function standoutCard() {
    const { channels, videos, days } = st().value;
    const names = new Map(channels.map((c) => [c.id, c.handle]));
    const top = igStandouts(channels, videos, days);
    const rows = top.map((v) => `<li><a href="${esc(v.permalink ?? "#")}" target="_blank" rel="noopener noreferrer"><b>${esc(firstLine(v.title))}</b></a>
      <span class="muted small">${esc(names.get(v.competitor_id) ?? "")} · vor ${Math.round(v.age)} Tagen · <b class="kon-factor">${esc(fmt1(v.factor))}×</b> üblich · ${esc(fmtViews(v.likes))} Likes · ${esc(fmtViews(v.comments))} Kommentare</span></li>`).join("");
    return `<section class="card"><h3>Auffällig bei anderen Kanälen (60 Tage)</h3>
      <p class="muted small">Instagram zeigt bei fremden Konten keine Aufrufe, darum Likes: «3×» heisst dreimal so viele wie üblich auf diesem Kanal.</p>
      ${rows ? `<ol class="lab-list">${rows}</ol>` : `<p class="note small">${videos.length ? "Gerade sticht nichts heraus." : "Noch keine Zahlen. Sie kommen mit dem nächsten Tageslauf oder mit «Jetzt holen»."}</p>`}</section>`;
  }

  function lessonsCard() {
    const s = st();
    const all = s.value.lessons;
    const shown = all.filter((l) => (s.filter === "offen" ? l.status === "neu" || l.status === "im_test" : l.status === s.filter));
    const tabs = [["offen", "Offen"], ["bestaetigt", "Bestätigt"], ["verworfen", "Verworfen"]].map(([v, l]) =>
      `<button class="seg-btn${s.filter === v ? " on" : ""}" data-action="soc-lab-filter" data-value="${v}" aria-pressed="${s.filter === v}">${l} · ${num(all.filter((x) => (v === "offen" ? x.status === "neu" || x.status === "im_test" : x.status === v)).length)}</button>`).join("");
    const rows = shown.map((l) => `<li class="lab-lesson"><div><b>${esc(l.title)}</b> <span class="chip small">${esc(LESSON_STATUS[l.status] ?? l.status)}</span>
        <span class="muted small">${esc(LESSON_SOURCE[l.source] ?? l.source)} · ${esc(relTime(l.created_at))}</span>
        ${l.body ? `<p class="small">${esc(l.body)}</p>` : ""}${l.evidence ? `<p class="muted small">Beleg: ${esc(l.evidence)}</p>` : ""}</div>
        <div class="kon-acts">${l.status !== "bestaetigt" ? `<button class="link" data-action="soc-lab-status" data-id="${esc(l.id)}" data-value="bestaetigt">Bestätigt</button>` : ""}
          ${l.status !== "verworfen" ? `<button class="link" data-action="soc-lab-status" data-id="${esc(l.id)}" data-value="verworfen">Verwerfen</button>` : ""}
          ${l.status === "neu" ? `<button class="link" data-action="soc-lab-status" data-id="${esc(l.id)}" data-value="im_test">Testen</button>` : ""}</div></li>`).join("");
    return `<section class="card"><div class="kon-head-row"><h3>Lernlog</h3><div class="seg" role="group" aria-label="Status">${tabs}</div></div>
      <p class="muted small">Was wir aus Zahlen, anderen Kanälen und deinen Markern lernen. Claude trägt ein und testet, du bestätigst oder verwirfst.</p>
      ${rows ? `<ol class="lab-list">${rows}</ol>` : `<p class="note small">Hier ist nichts.</p>`}</section>`;
  }

  function channelsCard() {
    const s = st();
    const rows = s.value.channels.map((c) => `<tr class="${c.active ? "" : "muted"}">
        <td><a href="https://www.instagram.com/${esc(c.handle.slice(1))}/" target="_blank" rel="noopener noreferrer"><b>${esc(c.title || c.handle)}</b></a><br><span class="muted small">${esc(c.handle)}${c.note ? ` · ${esc(c.note)}` : ""}</span>
          ${c.last_error ? `<br><span class="error small">${esc(c.last_error)}</span>` : ""}</td>
        <td class="num">${c.subscribers != null ? esc(fmtViews(c.subscribers)) : "–"}</td>
        <td class="num">${c.last_checked_at ? esc(relTime(c.last_checked_at)) : "–"}</td>
        <td class="kon-acts"><button class="link" data-action="soc-lab-active" data-id="${esc(c.id)}" data-value="${c.active ? "0" : "1"}">${c.active ? "Pause" : "Wieder an"}</button>
          <button class="link" data-action="soc-lab-remove" data-id="${esc(c.id)}">Entfernen</button></td></tr>`).join("");
    return `<section class="card"><div class="kon-head-row"><h3>Beobachtete Instagram-Kanäle</h3>
        <button class="btn ghost" data-action="soc-lab-run"${s.running ? " disabled" : ""}>${s.running ? "Hole …" : "Jetzt holen"}</button></div>
      <p class="muted small">Öffentliche Zahlen der letzten 100 Beiträge, einmal pro Tag. Nur Business- und Creator-Konten.</p>
      <div class="table-wrap"><table class="kon-table"><thead><tr><th>Kanal</th><th class="num">Follower</th><th class="num">Geholt</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
      <form class="kon-add" data-form="soc-lab-add">
        <input name="soc-lab-handle" placeholder="@kanal oder Instagram-Link" value="${esc(s.input)}" autocomplete="off" aria-label="Kanal">
        <input name="soc-lab-note" placeholder="Warum? (optional)" value="${esc(s.note)}" autocomplete="off" aria-label="Notiz">
        <button class="btn">Hinzufügen</button></form>${tokenNote()}</section>`;
  }

  // the Facebook token reads the numbers of other accounts; without it they stop silently
  function tokenNote() {
    const ends = st().tokenEnds;
    if (!ends) return "";
    const days = Math.floor((Date.parse(ends) - Date.now()) / 864e5);
    return `<p class="${days < 21 ? "error" : "muted"} small">Facebook-Zugang für diese Zahlen: ${days < 0 ? "abgelaufen" : `gültig bis ${esc(new Date(ends).toLocaleDateString("de-CH"))}`}${days < 21 ? ". Bitte erneuern (docs/social-outreach.md, Schritt 5)." : "."}</p>`;
  }

  async function onClick(action, el) {
    const s = st();
    switch (action) {
      case "soc-lab-talk":
        try { await data.logComment(el.dataset.id, el.dataset.value); s.targets = await data.loadCommentTargets(); } catch (err) { toast(errorText(err)); }
        render(); return true;
      case "soc-lab-youtube": s.youtube = !s.youtube; render(); return true;
      case "soc-lab-rule": {
        const slug = el.dataset.value;
        s.rule = s.rule === slug ? null : slug;
        render();
        if (s.rule && s.ruleText[slug] == null) {
          try { s.ruleText[slug] = await data.loadRule(slug); } catch (err) { s.rule = null; toast(errorText(err)); }
          render();
        }
        return true;
      }
      case "soc-lab-filter": s.filter = el.dataset.value; render(); return true;
      case "soc-lab-status":
        try { await data.setLessonStatus(el.dataset.id, el.dataset.value); } catch (err) { toast(errorText(err)); }
        await load(true); return true;
      case "soc-lab-run": {
        s.running = true; render();
        try {
          const r = await data.runCompetitors();
          const failed = (r.results ?? []).filter((x) => x.status === "failed").length;
          toast(failed ? `Geholt, ${failed} mit Fehler.` : "Geholt.");
        } catch (err) { toast(errorText(err)); }
        s.running = false;
        await load(true); return true;
      }
      case "soc-lab-active":
        try { await data.setCompetitorActive(el.dataset.id, el.dataset.value === "1"); } catch (err) { toast(errorText(err)); }
        await load(true); return true;
      case "soc-lab-remove":
        if (!confirm("Diesen Kanal entfernen? Seine Zahlen werden gelöscht.")) return true;
        try { await data.removeCompetitor(el.dataset.id); } catch (err) { toast(errorText(err)); }
        await load(true); return true;
    }
    return false;
  }

  async function onSubmit(form) {
    if (form.dataset.form !== "soc-lab-add") return false;
    const s = st();
    const handle = parseIgHandle(s.input);
    if (!handle) { toast("Bitte @kanal oder einen Instagram-Link eingeben."); return true; }
    try {
      await data.addCompetitor(handle, s.note.trim().slice(0, 300), "instagram");
      s.input = ""; s.note = "";
    } catch (err) { toast(/duplicate|unique/i.test(String(err.message)) ? "Steht schon auf der Liste." : errorText(err)); }
    await load(true);
    return true;
  }

  function onInput(e) {
    if (e.target.name === "soc-lab-handle") { st().input = e.target.value; return true; }
    if (e.target.name === "soc-lab-note") { st().note = e.target.value; return true; }
    return false;
  }

  return { view, onClick, onSubmit, onInput };
}
