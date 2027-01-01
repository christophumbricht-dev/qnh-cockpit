// Reiter «E-Mail» (Downwind): write to pilots through the app's Edge Function admin-mail (hello@flydownwind.ch).
// Every pilot gets a mail of their own; nothing goes out without «Senden» and a confirmation.
import { esc, num, relTime } from "../format.js";
import * as api from "../api.js";
import { APPS } from "../apps.js";
import { TEMPLATES, personalize, pick, resultRows, sendBlocker } from "./logic.js";

const DRAFT = (a) => `qnh-mail-draft-${a.id}`;

export function createMail({ S, render, toast, errorText }) {
  S.mail = {};
  const st = (a) => (S.mail[a.id] ??= (() => {
    let draft = {};
    try { draft = JSON.parse(localStorage.getItem(DRAFT(a)) ?? "{}"); } catch { /* no draft */ }
    return { value: null, loading: false, error: null, sel: new Set(), subject: draft.subject ?? "", text: draft.text ?? "", busy: null, results: null, preview: false };
  })());
  const save = (a) => { const m = st(a); try { localStorage.setItem(DRAFT(a), JSON.stringify({ subject: m.subject, text: m.text })); } catch { /* private mode */ } };

  async function load(a, force = false) {
    const m = st(a);
    if (m.loading || (m.value && !force)) return;
    m.loading = true;
    render();
    try {
      m.value = await api.mailList(a);
      m.error = null;
    } catch (err) {
      m.error = err;
    }
    m.loading = false;
    render();
  }

  function view(a) {
    const m = st(a);
    if (!m.value) {
      if (m.error) return `<section class="card"><p class="error">${esc(errorText(m.error))}</p><button class="btn" data-action="mail-reload" data-app="${a.id}">Nochmals versuchen</button></section>`;
      return `<p class="muted loading">Lädt die Piloten …</p>`;
    }
    const v = m.value;
    const list = v.recipients ?? [];
    const blocker = sendBlocker(m);
    const sample = list.find((r) => m.sel.has(r.id)) ?? list[0];
    const setup = v.configured ? "" : `<p class="note">Der Versand ist noch nicht eingerichtet: Es fehlt das Passwort von hello@flydownwind.ch als Secret <code>MAIL_SMTP_PASSWORD</code> im Downwind-Projekt. Anleitung: <code>docs/mail.md</code>. Schreiben und Empfänger wählen geht schon.</p>`;

    const rows = list.map((r) => `<li><label class="mail-row"><input type="checkbox" data-action="mail-toggle" data-app="${a.id}" data-id="${esc(r.id)}"${m.sel.has(r.id) ? " checked" : ""} />
      <span><b>${esc(r.name || r.email)}</b><br><span class="muted small">${esc(r.email)}${r.iphone ? " · iPhone" : ""} · ${num(r.flights)} Flüge · seit ${esc(relTime(r.since))}</span></span></label></li>`).join("");

    const results = m.results ? `<section class="card"><h3>Gesendet</h3><ul class="store-list">${resultRows(list, m.results).map((r) =>
      `<li><div><b>${esc(r.name)}</b><br><span class="muted small">${esc(r.email)}${r.error ? ` · ${esc(r.error)}` : ""}</span></div><span class="st-pill ${r.ok ? "ok" : "alert"}">${r.ok ? "gesendet" : "nicht gesendet"}</span></li>`).join("")}</ul></section>` : "";

    return `${setup}${results}
    <div class="mail-grid">
      <section class="card"><h3>Empfänger <span class="muted small">${num(m.sel.size)} von ${num(list.length)}</span></h3>
        <div class="chips"><button class="chip" data-action="mail-pick" data-app="${a.id}" data-value="all">Alle</button><button class="chip" data-action="mail-pick" data-app="${a.id}" data-value="iphone">Nur iPhone</button><button class="chip" data-action="mail-pick" data-app="${a.id}" data-value="none">Keine</button></div>
        <ul class="mail-list">${rows || `<li class="muted">Noch keine Piloten.</li>`}</ul>
        <p class="hint">Ohne Testkonten und gesperrte. «iPhone» heisst: App installiert und Mitteilungen erlaubt.</p>
      </section>
      <section class="card"><h3>Mail</h3>
        <p class="muted small">Von ${esc(v.from ?? "")}. Antworten kommen in dieses Postfach.</p>
        <div class="chips">${TEMPLATES.map((t) => `<button class="chip" data-action="mail-template" data-app="${a.id}" data-value="${t.id}">${esc(t.label)}</button>`).join("")}</div>
        <label class="field"><span>Betreff</span><input name="mail-subject" data-app="${a.id}" maxlength="200" value="${esc(m.subject)}" /></label>
        <label class="field"><span>Text</span><textarea name="mail-text" data-app="${a.id}" rows="14">${esc(m.text)}</textarea></label>
        <p class="hint"><code>{vorname}</code> wird durch den Vornamen ersetzt. Jede Person bekommt eine eigene Mail und sieht die anderen nicht.</p>
        <div class="mail-actions">
          <button class="btn ghost" data-action="mail-preview" data-app="${a.id}">${m.preview ? "Vorschau schliessen" : "Vorschau"}</button>
          <button class="btn ghost" data-action="mail-test" data-app="${a.id}"${m.busy || !v.configured ? " disabled" : ""}>${m.busy === "test" ? "Sendet …" : "Test an mich"}</button>
          <button class="btn" data-action="mail-send" data-app="${a.id}"${m.busy || blocker || !v.configured ? " disabled" : ""}>${m.busy === "send" ? "Sendet …" : `An ${num(m.sel.size)} senden`}</button>
        </div>
        ${blocker && v.configured ? `<p class="muted small">${esc(blocker)}</p>` : ""}
        ${m.preview ? `<div class="mail-preview"><p class="muted small">So sieht es ${sample ? `für ${esc(sample.name || sample.email)}` : ""} aus:</p><p><b>${esc(m.subject)}</b></p><pre>${esc(personalize(m.text, sample?.name ?? ""))}</pre></div>` : ""}
      </section>
    </div>`;
  }

  async function onClick(action, el) {
    const a = { id: el.dataset.app };
    const app = APPS.find((x) => x.id === a.id);
    if (!app) return;
    const m = st(a);
    if (action === "mail-reload") { m.error = null; return load(app, true); }
    if (action === "mail-toggle") {
      if (m.sel.has(el.dataset.id)) m.sel.delete(el.dataset.id); else m.sel.add(el.dataset.id);
      return render();
    }
    if (action === "mail-pick") { m.sel = pick(m.value?.recipients ?? [], el.dataset.value); return render(); }
    if (action === "mail-preview") { m.preview = !m.preview; return render(); }
    if (action === "mail-template") {
      const t = TEMPLATES.find((x) => x.id === el.dataset.value);
      if (!t) return;
      if ((m.subject || m.text) && !confirm("Den jetzigen Text durch die Vorlage ersetzen?")) return;
      m.subject = t.subject;
      m.text = t.text;
      m.results = null;
      save(a);
      return render();
    }
    if (action === "mail-test" || action === "mail-send") {
      if (action === "mail-send") {
        const n = m.sel.size;
        if (!confirm(`Jetzt ${n} Mail${n === 1 ? "" : "s"} mit dem Betreff «${m.subject}» senden? Das lässt sich nicht zurückholen.`)) return;
      }
      m.busy = action === "mail-test" ? "test" : "send";
      render();
      try {
        if (action === "mail-test") {
          const r = await api.mailTest(app, m.subject, m.text);
          toast(`Test an ${r.to} gesendet`);
        } else {
          const r = await api.mailSend(app, m.subject, m.text, [...m.sel]);
          m.results = r.results ?? [];
          const ok = m.results.filter((x) => x.ok).length;
          toast(`${ok} von ${m.results.length} gesendet`);
          if (ok === m.results.length) m.sel = new Set();
        }
      } catch (err) {
        toast(errorText(err));
      }
      m.busy = null;
      return render();
    }
  }

  // typing: keep the draft without re-rendering (the fields keep their own value and focus)
  function onInput(e) {
    const name = e.target.name;
    if (name !== "mail-subject" && name !== "mail-text") return false;
    const a = { id: e.target.dataset.app };
    const m = st(a);
    if (name === "mail-subject") m.subject = e.target.value; else m.text = e.target.value;
    save(a);
    return true;
  }

  return { load, view, onClick, onInput };
}
