// Reiter «E-Mail» (Downwind): write to pilots through the app's Edge Function admin-mail (hello@flydownwind.ch).
// Every pilot gets a mail of their own; nothing goes out without «Senden» and a confirmation.
import { esc, num, relTime } from "../format.js";
import * as api from "../api.js";
import { APPS } from "../apps.js";
import { TEMPLATES, htmlMail, personalize, pick, resultRows, sendBlocker, upgradeDraft } from "./logic.js";

// htmlMail escapes the text itself, so its body can go straight into the page.
const mailBody = (text) => htmlMail(text).replace(/^[\s\S]*?<body[^>]*>|<\/body>[\s\S]*$/g, "");
// Incoming mails: escaped first, then https:// addresses become links that open in a new tab.
const linkify = (html) => html.replace(/https?:\/\/[^\s<>"]+/g, (u) => `<a href="${u}" target="_blank" rel="noopener noreferrer">${u}</a>`);
const DRAFT = (a) => `qnh-mail-draft-${a.id}`;

export function createMail({ S, render, toast, errorText }) {
  S.mail = {};
  const st = (a) => (S.mail[a.id] ??= (() => {
    let draft = {};
    try { draft = JSON.parse(localStorage.getItem(DRAFT(a)) ?? "{}"); } catch { /* no draft */ }
    return { value: null, loading: false, error: null, sel: new Set(), subject: draft.subject ?? "", text: upgradeDraft(draft.text), busy: null, results: null, preview: false,
      mode: "write", inbox: { value: null, loading: false, error: null }, open: null, reply: "" };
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

  async function loadInbox(a, force = false) {
    const m = st(a);
    const ib = m.inbox;
    if (ib.loading || (ib.value && !force)) return;
    ib.loading = true;
    render();
    try {
      ib.value = (await api.mailInbox(a)).messages ?? [];
      ib.error = null;
    } catch (err) {
      ib.error = err;
    }
    ib.loading = false;
    render();
  }

  async function openMessage(a, uid) {
    const m = st(a);
    m.open = { uid, message: null, loading: true, error: null };
    m.reply = "";
    render();
    try {
      m.open.message = (await api.mailMessage(a, uid)).message;
      const row = m.inbox.value?.find((x) => x.uid === uid);
      if (row) row.seen = true;
    } catch (err) {
      m.open.error = err;
    }
    m.open.loading = false;
    render();
  }

  const modeTabs = (a, m) => {
    const unread = (m.inbox.value ?? []).filter((x) => !x.seen).length;
    return `<div class="chips mail-modes"><button class="chip${m.mode === "write" ? " on" : ""}" data-action="mail-mode" data-app="${a.id}" data-value="write">Schreiben</button>
      <button class="chip${m.mode === "inbox" ? " on" : ""}" data-action="mail-mode" data-app="${a.id}" data-value="inbox">Posteingang${unread ? ` <span class="badge">${unread}</span>` : ""}</button></div>`;
  };

  function inboxView(a, m) {
    const ib = m.inbox;
    const head = `<div class="toolbar"><span class="muted small">hello@flydownwind.ch · neueste 50</span><button class="btn ghost" data-action="mail-inbox-reload" data-app="${a.id}"${ib.loading ? " disabled" : ""}>${ib.loading ? "Lädt …" : "Aktualisieren"}</button></div>`;
    if (!ib.value) return head + (ib.error ? `<p class="error">${esc(errorText(ib.error))}</p>` : `<p class="muted loading">Holt die Mails …</p>`);
    const o = m.open;
    const list = ib.value.length ? `<ul class="store-list mail-inbox">${ib.value.map((x) => `<li class="${o?.uid === x.uid ? "on" : ""}${x.seen ? "" : " unread"}" data-action="mail-open" data-app="${a.id}" data-id="${x.uid}">
        <div><b>${esc(x.fromName || x.from)}</b>${x.answered ? ` <span class="muted small">↩ beantwortet</span>` : ""}<br><span class="small">${esc(x.subject || "(ohne Betreff)")}</span></div>
        <span class="muted small">${esc(relTime(x.date))}</span></li>`).join("")}</ul>` : `<p class="muted">Keine Mails.</p>`;
    let detail = "";
    if (o) {
      const msg = o.message;
      detail = `<section class="card mail-open">${o.loading ? `<p class="muted loading">Öffnet …</p>` : o.error ? `<p class="error">${esc(errorText(o.error))}</p>` : `
        <p class="muted small">${esc(msg.fromName ? `${msg.fromName} <${msg.from}>` : msg.from)} · ${esc(relTime(msg.date))}</p>
        <h3>${esc(msg.subject || "(ohne Betreff)")}</h3>
        <div class="mail-body">${linkify(esc(msg.text))}</div>
        <label class="field"><span>Antwort</span><textarea name="mail-reply" data-app="${a.id}" rows="6">${esc(m.reply)}</textarea></label>
        <p class="hint">Geht an ${esc(msg.from)}, mit «Re:» und der Originalmail darunter.</p>
        <div class="mail-actions"><button class="btn ghost" data-action="mail-close" data-app="${a.id}">Schliessen</button>
          <button class="btn ghost danger" data-action="mail-delete" data-app="${a.id}"${m.busy ? " disabled" : ""}>${m.busy === "delete" ? "Löscht …" : "Löschen"}</button>
          <button class="btn" data-action="mail-reply" data-app="${a.id}"${m.busy ? " disabled" : ""}>${m.busy === "reply" ? "Sendet …" : "Antworten"}</button></div>`}
      </section>`;
    }
    return `${head}<div class="mail-grid"><section class="card">${list}</section>${detail}</div>`;
  }

  function view(a) {
    const m = st(a);
    if (m.mode === "inbox") return modeTabs(a, m) + (m.value && !m.value.configured ? `<p class="note">Der Posteingang braucht das Secret <code>MAIL_SMTP_PASSWORD</code> (docs/mail.md).</p>` : inboxView(a, m));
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

    return `${modeTabs(a, m)}${setup}${results}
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
        <p class="hint"><code>{vorname}</code> wird durch den Vornamen ersetzt. Link: <code>[Text](https://…)</code> zeigt nur den Text als Link. Jede Person bekommt eine eigene Mail und sieht die anderen nicht.</p>
        <div class="mail-actions">
          <button class="btn ghost" data-action="mail-preview" data-app="${a.id}">${m.preview ? "Vorschau schliessen" : "Vorschau"}</button>
          <button class="btn ghost" data-action="mail-test" data-app="${a.id}"${m.busy || !v.configured ? " disabled" : ""}>${m.busy === "test" ? "Sendet …" : "Test an mich"}</button>
          <button class="btn" data-action="mail-send" data-app="${a.id}"${m.busy || blocker || !v.configured ? " disabled" : ""}>${m.busy === "send" ? "Sendet …" : `An ${num(m.sel.size)} senden`}</button>
        </div>
        ${blocker && v.configured ? `<p class="muted small">${esc(blocker)}</p>` : ""}
        ${m.preview ? `<div class="mail-preview"><p class="muted small">So sieht es ${sample ? `für ${esc(sample.name || sample.email)}` : ""} aus:</p><p><b>${esc(m.subject)}</b></p><div class="mail-html">${mailBody(personalize(m.text, sample?.name ?? ""))}</div></div>` : ""}
      </section>
    </div>`;
  }

  async function onClick(action, el) {
    const a = { id: el.dataset.app };
    const app = APPS.find((x) => x.id === a.id);
    if (!app) return;
    const m = st(a);
    if (action === "mail-reload") { m.error = null; return load(app, true); }
    if (action === "mail-mode") {
      m.mode = el.dataset.value === "inbox" ? "inbox" : "write";
      if (m.mode === "inbox") loadInbox(app);
      return render();
    }
    if (action === "mail-inbox-reload") return loadInbox(app, true);
    if (action === "mail-open") return openMessage(app, Number(el.dataset.id));
    if (action === "mail-close") { m.open = null; return render(); }
    if (action === "mail-delete") {
      const msg = m.open?.message;
      if (!msg || !confirm(`Mail von ${msg.fromName || msg.from} in den Papierkorb legen?`)) return;
      m.busy = "delete";
      render();
      try {
        await api.mailDelete(app, msg.uid);
        if (m.inbox.value) m.inbox.value = m.inbox.value.filter((x) => x.uid !== msg.uid);
        m.open = null;
        toast("In den Papierkorb gelegt");
      } catch (err) {
        toast(errorText(err));
      }
      m.busy = null;
      return render();
    }
    if (action === "mail-reply") {
      const msg = m.open?.message;
      if (!msg || !m.reply.trim()) return toast("Antwort ist leer");
      if (!confirm(`Antwort an ${msg.from} senden?`)) return;
      m.busy = "reply";
      render();
      try {
        await api.mailReply(app, msg.uid, m.reply);
        toast(`Antwort an ${msg.from} gesendet`);
        const row = m.inbox.value?.find((x) => x.uid === msg.uid);
        if (row) row.answered = true;
        m.reply = "";
        m.open = null;
      } catch (err) {
        toast(errorText(err));
      }
      m.busy = null;
      return render();
    }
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
    if (name !== "mail-subject" && name !== "mail-text" && name !== "mail-reply") return false;
    const a = { id: e.target.dataset.app };
    const m = st(a);
    if (name === "mail-reply") { m.reply = e.target.value; return true; }
    if (name === "mail-subject") m.subject = e.target.value; else m.text = e.target.value;
    save(a);
    return true;
  }

  return { load, view, onClick, onInput };
}
