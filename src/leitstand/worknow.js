// Card «Ich arbeite gerade» on «Für dich» (Christoph 21.12.2026): what really runs, from the report of the gaming PC.
import { esc, relTime } from "../format.js";
import { isStale } from "./logic.js";

const SHOW = 5;

// row = { now: { chats, waiting, gpu }, updated_at } or null
export function workNowHtml(row, now = Date.now()) {
  const n = row?.now;
  if (!n) return "";
  const head = (title, live) => `<h2><span class="wn-dot${live ? " live" : ""}"></span>${title}</h2>`;
  const foot = (text) => `<p class="wn-foot muted small">${text} <a class="link" href="#leitstand">Alles im Leitstand</a></p>`;
  if (isStale(row.updated_at, now)) return `<section class="card wn">${head("Keine aktuelle Meldung", false)}<p class="muted small">Der Gaming-PC hat sich zuletzt ${esc(relTime(row.updated_at))} gemeldet. Was gerade läuft, weiss ich darum nicht.</p></section>`;
  const g = n.gpu, renders = g && !g.pause;
  const li = (b, text) => `<li><b>${esc(b)}</b>${text ? `<span class="muted small">${esc(text)}</span>` : ""}</li>`;
  const rows = n.chats.slice(0, SHOW).map((c) => li(c.title, c.step || "arbeitet"));
  const more = n.chats.length - SHOW;
  if (more > 0) rows.push(li(`und ${more} ${more === 1 ? "weiterer Chat" : "weitere Chats"}`, ""));
  if (g) {
    const queue = g.waiting ? `, ${g.waiting} ${g.waiting === 1 ? "Auftrag wartet" : "Aufträge warten"}` : "";
    rows.push(renders ? li("Grafikkarte", `rendert «${g.name}»${queue}`) : li("Grafikkarte", `macht Pause bis ${g.pause}, dann weiter mit «${g.name}»${queue}`));
  }
  if (n.waiting.length) rows.push(li("Warten auf ein Programm", `${n.waiting.slice(0, 6).join(", ")}${n.waiting.length > 6 ? " …" : ""}`));
  const live = n.chats.length > 0 || Boolean(renders);
  return `<section class="card wn">${head(live ? "Ich arbeite gerade" : "Gerade arbeite ich an nichts", live)}
    ${rows.length ? `<ul class="wn-list">${rows.join("")}</ul>` : ""}${foot(`Stand ${esc(relTime(row.updated_at))} ·`)}</section>`;
}
