// Project page «damals heute» (Zeitreise Schweiz shop, Christoph 24.12.2026: «ein interface um bestellungen zu managen,
// ich brauche die exakten koordinaten»). Orders come from the website as mails; Christoph pastes the mail here.
// Later the Stripe webhook writes them directly and the print workshop on the gaming PC sets `print_file`.
import { esc, relTime } from "../format.js";
import { addOrder, deleteOrder, loadOrders, updateOrder } from "./data.js";
import { STATUS, centerOf, counts, filterOrders, formatLabel, frameLabel, geoAdminUrl, isOpen, nextStatus, parseOrderMail, prevStatus, priceOf, productLabel, sizeM, statusLabel, toLV95, yearsText } from "./logic.js";

const chf = (n) => (n == null ? "–" : `CHF ${n}.–`);
const deg = (v) => Number(v).toFixed(6);
const swiss = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "'");

export function createShop({ S, render, toast, errorText }) {
  S.shop = { rows: undefined, loading: false, error: null, filter: "open", open: null, paste: "", pasteError: "", busy: false, notes: {} };
  const st = () => S.shop;

  async function load(force) {
    const s = st();
    if (s.loading || (s.rows !== undefined && !force)) return;
    s.loading = true;
    try { s.rows = await loadOrders(); s.error = null; }
    catch (e) { s.rows ??= null; s.error = e.code === "42P01" || /shop_orders/.test(e.message) ? "missing" : errorText(e); }
    s.loading = false;
    render();
  }

  // open orders that wait for Christoph: paid ones need a print file and the order at Gelato
  const fresh = (r) => r.source === "web" && !r.seen_at && r.status === "reserved";
  const badge = () => (st().rows ?? []).filter((r) => fresh(r) || r.status === "paid" || r.status === "file_ready").length;

  function view() {
    const s = st();
    if (s.error === "missing") return `<section class="card calm-card"><div><h2>Noch nicht eingerichtet</h2><p class="muted">Die Tabelle für die Bestellungen fehlt noch in QNH Core. Einmal im SQL-Editor <code>supabase/migrations/20261224100000_shop_orders.sql</code> ausführen.</p></div></section>`;
    if (s.rows === undefined) return `<p class="muted loading">Lädt …</p>`;
    if (s.rows === null) return `<p class="note">${esc(s.error ?? "Die Bestellungen lassen sich nicht laden.")}</p>`;
    const c = counts(s.rows);
    const tile = (label, n, sub = "") => `<div class="tile"><span class="tile-label">${esc(label)}</span><span class="tile-num">${n}</span>${sub ? `<span class="tile-sub">${esc(sub)}</span>` : ""}</div>`;
    const sum = s.rows.filter((r) => isOpen(r.status) && r.status !== "reserved").reduce((t, r) => t + (priceOf(r) ?? 0), 0);
    const list = filterOrders(s.rows, s.filter);
    const filters = [["open", `Offen (${c.open})`], ...STATUS.filter(([id]) => c[id]).map(([id, l]) => [id, `${l} (${c[id]})`]), ["all", `Alle (${c.all})`]];
    return `<div class="tiles">
        ${tile("Vorgemerkt", c.reserved, "noch nicht bezahlt")}
        ${tile("Bezahlt", c.paid, "Druckdatei machen")}
        ${tile("Druckdatei fertig", c.file_ready, "bei Gelato bestellen")}
        ${tile("Unterwegs", c.at_printer, sum ? `${chf(sum)} bezahlt und offen` : "")}
      </div>
      ${pasteCard()}
      <div class="toolbar"><div class="chips" role="group" aria-label="Filter">${filters.map(([id, l]) => `<button class="chip${s.filter === id ? " on" : ""}" data-action="shop-filter" data-value="${id}" aria-pressed="${s.filter === id}">${esc(l)}</button>`).join("")}</div></div>
      ${list.length ? list.map(item).join("") : `<p class="empty muted">${s.filter === "open" ? "Keine offene Bestellung." : "Keine Bestellung in dieser Liste."}</p>`}`;
  }

  function pasteCard() {
    const s = st();
    return `<details class="card shop-paste"${s.paste || s.pasteError ? " open" : ""}>
      <summary><b>Bestellung aus Mail einfügen</b> <span class="muted small">Die ganze Mail von der Website hier hineinkopieren.</span></summary>
      <form data-form="shop-add" class="shop-form">
        <label class="field">Mail-Text<textarea name="shop-paste" rows="6" placeholder="Guten Tag … Link: … DH-20261224-ABCD {&quot;v&quot;:1,…}">${esc(s.paste)}</textarea></label>
        ${s.pasteError ? `<p class="warn small">${esc(s.pasteError)}</p>` : ""}
        <div class="row"><button class="btn" type="submit"${s.busy ? " disabled" : ""}>Übernehmen</button></div>
      </form>
    </details>`;
  }

  function item(r) {
    const s = st(), sp = r.spec ?? {}, open = s.open === r.id;
    const what = [productLabel(sp.product), formatLabel(sp.format), sp.product === "book" ? "" : frameLabel(sp.frame)].filter(Boolean).join(" · ");
    const next = nextStatus(r.status);
    return `<article class="item shop-order${isOpen(r.status) ? "" : " done"}">
      <div class="meta"><b class="mono-num">${esc(r.id)}</b><span class="pill ${esc(r.status)}">${esc(statusLabel(r.status))}</span>${fresh(r) ? `<span class="pill paid">neu</span>` : ""}${r.source === "web" ? `<span>von der Website</span>` : ""}<span>${relTime(r.created_at)}</span>${r.customer ? `<span>${esc(r.customer)}</span>` : ""}</div>
      <p class="text"><b>${esc(what)}</b> · ${esc(yearsText(sp))} · ${esc(chf(priceOf(r)))}${sp.text ? `<br><span class="muted">Eigener Satz: «${esc(sp.text)}»</span>` : ""}</p>
      ${r.note ? `<p class="small muted">${esc(r.note)}</p>` : ""}
      <div class="actions">
        ${next ? `<button class="btn" data-action="shop-status" data-id="${esc(r.id)}" data-value="${next}">Weiter: ${esc(statusLabel(next))}</button>` : ""}
        <button class="btn ghost" data-action="shop-open" data-id="${esc(r.id)}" aria-expanded="${open}">${open ? "Weniger" : "Koordinaten und Details"}</button>
      </div>
      ${open ? details(r) : ""}
    </article>`;
  }

  function details(r) {
    const sp = r.spec ?? {}, b = sp.bbox ?? [0, 0, 0, 0];
    const [cx, cy] = centerOf(b), [e, n] = toLV95(cx, cy), [w, h] = sizeM(b);
    const [e1, n1] = toLV95(b[0], b[1]), [e2, n2] = toLV95(b[2], b[3]);
    const prev = prevStatus(r.status);
    const note = st().notes[r.id] ?? r.note ?? "";
    return `<div class="shop-detail">
      <table class="shop-coords"><tbody>
        <tr><th>Mitte</th><td class="mono-num">${deg(cy)} N, ${deg(cx)} E</td><td class="mono-num">LV95 ${swiss(e)} / ${swiss(n)}</td></tr>
        <tr><th>Ecke unten links</th><td class="mono-num">${deg(b[1])} N, ${deg(b[0])} E</td><td class="mono-num">${swiss(e1)} / ${swiss(n1)}</td></tr>
        <tr><th>Ecke oben rechts</th><td class="mono-num">${deg(b[3])} N, ${deg(b[2])} E</td><td class="mono-num">${swiss(e2)} / ${swiss(n2)}</td></tr>
        <tr><th>Ausschnitt</th><td colspan="2">${swiss(w)} × ${swiss(h)} m am Boden · Zoom ${esc(sp.zoom)} · ${sp.kind === "karte" ? "Karte" : "Luftbild"}</td></tr>
      </tbody></table>
      <p class="section-title small">Bilder</p>
      <ul class="shop-years">${(sp.years ?? []).map((y) => `<li><b>${esc(y.label)}</b> <span class="mono-num small">${esc(y.layer)} · ${esc(y.time ?? "")}</span>${y.url ? ` <a class="link small" href="${esc(y.url)}" target="_blank" rel="noopener">Quelle</a>` : ""}</li>`).join("")}</ul>
      ${r.print_file ? `<p class="small">Druckdatei: <span class="mono-num">${esc(r.print_file)}</span></p>` : `<p class="small muted">Druckdatei: noch keine. Die Druck-Werkstatt am Gaming-PC baut sie aus diesen Daten.</p>`}
      <div class="actions">
        <a class="btn ghost" href="${esc(geoAdminUrl(b))}" target="_blank" rel="noopener">Auf map.geo.admin.ch zeigen</a>
        ${sp.link ? `<a class="btn ghost" href="${esc(sp.link)}" target="_blank" rel="noopener">In der Zeitreise öffnen</a>` : ""}
        <button class="btn ghost" data-action="shop-copy" data-id="${esc(r.id)}">Bestelldaten kopieren</button>
      </div>
      <form data-form="shop-note" data-id="${esc(r.id)}" class="shop-form">
        <label class="field">Notiz<textarea name="shop-note" data-id="${esc(r.id)}" rows="2" placeholder="Adresse, Wunsch, Lieferdatum …">${esc(note)}</textarea></label>
        <div class="row"><button class="btn ghost" type="submit">Notiz speichern</button></div>
      </form>
      <div class="actions shop-more">
        ${prev ? `<button class="link" data-action="shop-status" data-id="${esc(r.id)}" data-value="${prev}">Zurück auf «${esc(statusLabel(prev))}»</button>` : ""}
        ${r.status === "cancelled" ? `<button class="link" data-action="shop-status" data-id="${esc(r.id)}" data-value="reserved">Wieder öffnen</button>`
          : r.status !== "shipped" ? `<button class="link danger" data-action="shop-status" data-id="${esc(r.id)}" data-value="cancelled">Stornieren</button>` : ""}
        <button class="link danger" data-action="shop-delete" data-id="${esc(r.id)}">Löschen</button>
      </div>
    </div>`;
  }

  function replace(row) {
    const s = st();
    s.rows = s.rows.some((r) => r.id === row.id) ? s.rows.map((r) => (r.id === row.id ? row : r)) : [row, ...s.rows];
  }

  async function onClick(action, el) {
    const s = st(), id = el.dataset.id;
    if (action === "shop-filter") { s.filter = el.dataset.value; return render(); }
    if (action === "shop-open") {
      s.open = s.open === id ? null : id;
      const r = s.rows.find((x) => x.id === id);
      if (s.open && r && fresh(r)) updateOrder(id, { seen_at: new Date().toISOString() }).then((row) => { replace(row); render(); }, () => {});
      return render();
    }
    if (action === "shop-copy") {
      const r = s.rows.find((x) => x.id === id);
      try { await navigator.clipboard.writeText(JSON.stringify(r.spec)); toast("Bestelldaten kopiert."); } catch { toast("Kopieren ging nicht."); }
      return;
    }
    if (action === "shop-status") {
      try { replace(await updateOrder(id, { status: el.dataset.value })); toast(`${id}: ${statusLabel(el.dataset.value)}`); }
      catch (e) { toast(errorText(e)); }
      return render();
    }
    if (action === "shop-delete") {
      if (!confirm(`Bestellung ${id} löschen? Das lässt sich nicht rückgängig machen. Für eine abgesagte Bestellung besser «Stornieren».`)) return;
      try { await deleteOrder(id); s.rows = s.rows.filter((r) => r.id !== id); s.open = null; toast(`${id} gelöscht.`); }
      catch (e) { toast(errorText(e)); }
      return render();
    }
  }

  async function onSubmit(form) {
    const s = st();
    if (form.dataset.form === "shop-add") {
      s.paste = form.querySelector("[name=shop-paste]").value;
      let o;
      try { o = parseOrderMail(s.paste); } catch (e) { s.pasteError = e.message; return render(); }
      s.busy = true; s.pasteError = ""; render();
      try {
        const spec = o.link ? { ...o.spec, link: o.link } : o.spec;
        replace(await addOrder({ id: o.id, spec, customer: o.customer }));
        s.paste = ""; s.open = o.id; s.filter = "open";
        toast(`${o.id} übernommen.`);
      } catch (e) {
        s.pasteError = e.code === "23505" ? `Die Bestellung ${o.id} ist schon in der Liste.` : errorText(e);
      }
      s.busy = false;
      return render();
    }
    if (form.dataset.form === "shop-note") {
      const id = form.dataset.id, note = form.querySelector("[name=shop-note]").value.slice(0, 4000);
      try { replace(await updateOrder(id, { note })); delete s.notes[id]; toast("Notiz gespeichert."); }
      catch (e) { toast(errorText(e)); }
      return render();
    }
  }

  // keep what is typed, so a re-render (realtime, loading) does not wipe it
  function onInput(e) {
    const t = e.target;
    if (t.name === "shop-paste") { st().paste = t.value; return true; }
    if (t.name === "shop-note") { st().notes[t.dataset.id] = t.value; return true; }
    return false;
  }

  // «Für dich»: paid orders wait for their print file, finished files for the order at Gelato
  function todos(a) {
    const c = counts(st().rows ?? []), out = [];
    const add = (n, one, many) => { if (n > 0) out.push({ app: a, tone: "info", lane: "today", waits: true, n, label: `${n} ${n === 1 ? one : many}`, href: `#${a.id}` }); };
    add((st().rows ?? []).filter(fresh).length, "neue Vormerkung von der Website", "neue Vormerkungen von der Website");
    add(c.paid, "Bestellung bezahlt: Druckdatei machen", "Bestellungen bezahlt: Druckdatei machen");
    add(c.file_ready, "Druckdatei fertig: bei Gelato bestellen", "Druckdateien fertig: bei Gelato bestellen");
    return out;
  }

  // one line on the card of the Projekte page
  function cardLine() {
    const rows = st().rows;
    if (!rows?.length) return "";
    const c = counts(rows);
    return `${c.open} ${c.open === 1 ? "Bestellung offen" : "Bestellungen offen"} · ${c.reserved} vorgemerkt · ${c.paid} bezahlt`;
  }

  return { load, view, badge, todos, cardLine, onClick, onSubmit, onInput };
}
