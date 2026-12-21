// Page «Briefing»: one point at a time, big buttons, one text field (the phone keyboard can dictate into it).
import { esc } from "../format.js";
import { quietReload } from "../refresh.js";
import * as data from "./data.js";
import { christophsTurn } from "../studio/pipeline.js";
import { current, latest, minutesLeft, openPoints } from "./logic.js";

const SAID = { yes: "Ja", no: "Nein", change: "Ändern", done: "Erledigt" };

export function createBriefing({ S, render, toast, errorText, icon, studio }) {
  S.brief = { value: undefined, loading: false, error: null, chosen: null, later: [], draft: "", busy: false, urls: {} };
  const st = () => S.brief;
  let off = null;
  const reload = quietReload(() => load(true), 800);

  async function load(force) {
    const s = st();
    if (s.loading || (s.value !== undefined && !force)) return;
    s.loading = true;
    try { s.value = latest(await data.load()); s.error = null; } catch (err) { s.value ??= null; s.error = errorText(err); }
    s.loading = false;
    off ??= data.subscribe(reload);
    render();
  }

  // the text lives in the state, so a reload while Christoph is typing never loses it
  document.addEventListener("input", (e) => { if (e.target.name === "br-note") st().draft = e.target.value; });
  function afterRender(root) {
    const el = root.querySelector('[name="br-note"]');
    if (!el) return;
    if (el.value !== st().draft) el.value = st().draft;
    if (document.activeElement === el) el.setSelectionRange(el.value.length, el.value.length);
  }

  const badge = () => openPoints(st().value).length;
  const lead = (b) => { const n = openPoints(b).length; return n ? `${n} ${n === 1 ? "Punkt" : "Punkte"}, etwa ${minutesLeft(b)} Min.` : "Alles beantwortet"; };

  // big card on «Für dich», only while something is open
  // outside the briefing hours only a quiet line: it can wait
  function card(big = true) {
    if (!badge()) return "";
    if (!big) return `<p class="muted small br-later"><a class="link" href="#briefing">${esc(st().value.name)}: ${esc(lead(st().value))}</a> Hat Zeit bis zum nächsten Briefing.</p>`;
    return `<a class="card br-start" href="#briefing">${icon("check", "br-ico")}<span><b>${esc(st().value.name)}</b><span class="muted small">${esc(lead(st().value))}</span></span><span class="btn">Los</span></a>`;
  }

  const studioRef = (p) => p?.link?.match(/^#studio\/([\w.-]+)$/)?.[1] ?? null;
  // Christoph approved the post or sent it back, right inside this point
  const studioDone = (p) => async (status, open) => {
    const [kind, note] = status === "approved" ? ["yes", "im Studio freigegeben"] : status === "dropped" ? ["no", "andere Idee"] : open ? ["change", `${open} ${open === 1 ? "Marker" : "Marker"} im Studio`] : ["yes", "passt, weiter"];
    try { await data.answer(p.id, kind, note); st().value = latest(await data.load()); } catch (err) { toast(errorText(err)); }
    st().chosen = null; st().draft = "";
    render();
    document.querySelector(".main-col")?.scrollTo?.(0, 0);
  };

  function pointHtml(b, p) {
    const s = st();
    const ref = studioRef(p);
    const post = ref ? studio.embed(ref, studioDone(p)) : null;
    const turn = post && christophsTurn(studio.refStatus(ref));
    if (p.image && !s.urls[p.image]) {
      s.urls[p.image] = "…";
      data.imageUrl(p.image).then((u) => { s.urls[p.image] = u; render(); }).catch(() => { s.urls[p.image] = "x"; render(); });
    }
    const url = s.urls[p.image];
    const img = !p.image ? "" : url === "x" ? `<p class="note">Das Bild lässt sich nicht laden.</p>` : url === "…" || !url ? `<p class="muted small">Bild lädt …</p>` : `<a href="${esc(url)}" target="_blank" rel="noopener"><img class="br-img" src="${esc(url)}" alt="Bild zu Punkt ${p.n}"></a>`;
    const dis = s.busy ? " disabled" : "";
    return `<section class="card br-point">
      <p class="eyebrow">Punkt ${b.points.indexOf(p) + 1} von ${b.points.length}${p.minutes ? ` · ${p.minutes} Min.` : ""}</p>
      <h2>${esc(p.title)}</h2>
      ${p.text ? `<p class="br-text">${esc(p.text)}</p>` : ""}${img}
      ${p.advice ? `<p class="br-advice"><b>Empfehlung:</b> ${esc(p.advice)}</p>` : ""}
      ${post ?? ""}${p.link && !post ? `<a class="btn ghost br-wide" href="${esc(p.link)}">Im Cockpit ansehen</a>` : ""}
      ${p.verdict ? `<p class="br-said">Deine Antwort: <b>${SAID[p.verdict]}</b>${p.note ? ` · ${esc(p.note)}` : ""}</p>` : ""}
      ${p.status === "done" ? "" : `${turn || (post && p.verdict) ? "" : post ? `<div class="br-act"><button class="btn" data-action="br-answer" data-value="yes"${dis}>Weiter</button></div>` : `<div class="br-act"><button class="btn ghost" data-action="br-answer" data-value="no"${dis}>Nein</button><button class="btn" data-action="br-answer" data-value="yes"${dis}>✓ ${esc(p.yes || "Ja")}</button></div>`}
      <label class="br-label" for="br-note">Etwas ändern? Schreiben oder diktieren</label>
      <textarea id="br-note" name="br-note" rows="3" maxlength="900" placeholder="Zum Beispiel: Titel kürzer, und erst am Donnerstag"></textarea>
      <div class="br-act"><button class="btn ghost" data-action="br-later"${dis}>Später</button><button class="btn ghost" data-action="br-answer" data-value="change"${dis}>So ändern</button></div>`}
    </section>`;
  }

  function listHtml(b, p) {
    return `<ol class="card br-list">${b.points.map((x) => `<li><button data-action="br-open" data-id="${esc(x.id)}"${x === p ? ' aria-current="step"' : ""}><span class="br-mark ${x.verdict ?? "open"}">${x.verdict ? (x.verdict === "no" ? "✕" : x.verdict === "change" ? "✎" : "✓") : b.points.indexOf(x) + 1}</span><span>${esc(x.title)}</span></button></li>`).join("")}</ol>`;
  }

  function view() {
    const s = st(), b = s.value;
    if (b === undefined) return `<p class="muted">Lädt …</p>`;
    const err = s.error ? `<p class="note">${esc(s.error)}</p>` : "";
    if (!b) return `${err}<section class="card"><h2>Noch kein Briefing</h2><p class="muted">Das Morgenbriefing kommt gegen 05:45, das Abendbriefing gegen 19:00.</p></section>`;
    const p = current(b, s.chosen, s.later);
    const end = p ? "" : `<section class="card br-point"><h2>Fertig ✓</h2><p class="br-text">Alles beantwortet. Claude setzt es um, sobald der Gaming-PC die Antworten abgeholt hat.</p>
      <a class="btn br-wide" href="#today">Briefing schliessen</a>
      <label class="br-label" for="br-note">Noch etwas? Idee, Link oder Wunsch</label>
      <textarea id="br-note" name="br-note" rows="4" maxlength="1000"></textarea>
      <div class="br-act"><button class="btn ghost" data-action="br-wish"${s.busy ? " disabled" : ""}>Senden</button></div>
      ${b.wishes.map((w) => `<p class="br-said">Gesendet: ${esc(w.note)}</p>`).join("")}</section>`;
    return `<div class="br-page">${err}${p ? pointHtml(b, p) : end}${b.points.length ? listHtml(b, p) : ""}</div>`;
  }
  function head() {
    const b = st().value;
    const day = b ? new Date(`${b.day}T12:00:00`).toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "long" }) : "";
    return `<header class="page-head"><div class="ph-title">${icon("check", "ph-icon")}<div><h1>${esc(b?.name ?? "Briefing")}</h1><p class="muted">${b ? `${esc(day)} · ${esc(lead(b))}` : "Punkt für Punkt durchgehen"}</p></div></div></header>`;
  }

  async function onClick(action, el) {
    const s = st(), b = s.value;
    if (s.busy || !b) return;
    const p = current(b, s.chosen, s.later);
    if (action === "br-open") { s.chosen = el.dataset.id; s.draft = ""; return render(); }
    if (action === "br-later") {
      s.later = [...s.later.filter((x) => x !== p.id), p.id];   // to the end of the row
      const next = openPoints(b).filter((x) => x.id !== p.id).sort((x, y) => s.later.indexOf(x.id) - s.later.indexOf(y.id))[0];
      s.chosen = next?.id ?? null; s.draft = "";
      return render();
    }
    s.busy = true; render();
    try {
      if (action === "br-wish") { await data.addWish(b.id, s.draft); toast("Gesendet."); }
      else if (action === "br-answer") {
        const ref = studioRef(p), text = s.draft.trim();
        // the comment on a post is also a marker in the studio, so the chat in charge finds it there
        if (el.dataset.value === "change" && text && ref && christophsTurn(studio.refStatus(ref))) await studio.feedback(text);
        await data.answer(p.id, el.dataset.value, s.draft);
      }
      s.draft = ""; s.chosen = null;
      s.value = latest(await data.load());
    } catch (err) { toast(errorText(err)); }
    s.busy = false; render();
    document.querySelector(".main-col")?.scrollTo?.(0, 0);
  }
  return { load, view, head, card, badge, onClick, afterRender };
}
