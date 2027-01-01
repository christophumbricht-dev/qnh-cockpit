// Reiter «E-Mail» of an app (Downwind): pure helpers, tested in tests/mail.test.mjs.

export const STORE_URL = "https://apps.apple.com/ch/app/downwind-fly-log-share/id6819140792";

// Drafts saved before the link texts (1.1.2027) carry the bare App Store address on a line of its own: turn it into the link.
export const upgradeDraft = (text) => (text ?? "").replace(/^[ \t]*https:\/\/apps\.apple\.com\/ch\/app\/downwind-fly-log-share\/id6819140792[ \t]*$/gm,
  () => (/Bonjour|Merci/.test(text) ? `[Télécharger Downwind sur l'App Store](${STORE_URL})` : `[Downwind im App Store laden](${STORE_URL})`));

// Ready texts (Christoph 1.1.2027: launch mail in German and French, a note for Android users).
export const TEMPLATES = [
  { id: "start-de", label: "App-Start (Deutsch)", subject: "Downwind ist im App Store", text:
`Hallo {vorname}

Danke, dass du Downwind getestet hast. Seit dem 1. Januar ist die App im Schweizer App Store, gratis:
[Downwind im App Store laden](${STORE_URL})

So wechselst du:
1. App aus dem App Store laden. Sie ersetzt die TestFlight-Fassung auf deinem iPhone.
2. Mit deinem bisherigen Konto anmelden. Deine Flüge sind alle noch da.

Downwind erkennt deine Flüge selbst und schreibt Off-Block, Start, Landung und On-Block ins Flugbuch. Im Feed erscheint nichts, bevor du es teilst.

Fällt dir etwas auf, antworte einfach auf diese Mail. Und wenn dir die App gefällt, freue ich mich über eine Bewertung im App Store.

Blue skies
Christoph` },
  { id: "start-fr", label: "App-Start (Französisch)", subject: "Downwind est sur l'App Store", text:
`Bonjour {vorname}

Merci d'avoir testé Downwind. Depuis le 1er janvier, l'app est disponible gratuitement sur l'App Store suisse :
[Télécharger Downwind sur l'App Store](${STORE_URL})

Pour passer à la nouvelle version :
1. Télécharge l'app depuis l'App Store. Elle remplace la version TestFlight sur ton iPhone.
2. Connecte-toi avec ton compte habituel. Tous tes vols sont toujours là.

Downwind reconnaît tes vols tout seul et note off-block, décollage, atterrissage et on-block dans ton carnet de vol. Rien n'apparaît dans le fil avant que tu le partages.

Si tu remarques quelque chose, réponds simplement à ce mail. Et si l'app te plaît, une note sur l'App Store me ferait très plaisir.

Blue skies
Christoph` },
  { id: "android", label: "Für Android-Nutzer", subject: "Downwind ist gestartet", text:
`Hallo {vorname}

Danke, dass du Downwind getestet hast. Seit dem 1. Januar ist die App im App Store, vorerst nur fürs iPhone. Dein Konto und deine Flüge bleiben gespeichert. Ich melde mich, sobald es etwas für Android gibt.

Blue skies
Christoph` },
];

export const firstName = (name) => (name ?? "").trim().split(/\s+/)[0]?.replace(/[^\p{L}\p{M}'-]/gu, "") ?? "";

// Same rule as the server (admin-mail/mail.ts): {vorname} → first name, else the placeholder and its space go.
export function personalize(text, name) {
  const first = firstName(name);
  return first ? text.replaceAll("{vorname}", first) : text.replace(/[ \t]?\{vorname\}/g, "");
}

// Quick selections: all, none, only those with the app on an iPhone.
export function pick(list, how) {
  if (how === "all") return new Set(list.map((r) => r.id));
  if (how === "iphone") return new Set(list.filter((r) => r.iphone).map((r) => r.id));
  return new Set();
}

// Can the mail go out? null when yes, else the reason.
export function sendBlocker(m) {
  if (!m.subject?.trim()) return "Betreff fehlt";
  if (!m.text?.trim()) return "Text fehlt";
  if (!m.sel?.size) return "Keine Empfänger gewählt";
  if (m.sel.size > 100) return "Höchstens 100 Empfänger auf einmal";
  return null;
}

// After sending: who got it, who not (with the reason), in list order.
export function resultRows(list, results) {
  const byId = new Map(list.map((r) => [r.id, r]));
  return (results ?? []).map((x) => ({ ...x, name: byId.get(x.id)?.name || byId.get(x.id)?.email || "?", email: byId.get(x.id)?.email ?? "" }));
}

// Links: «[Text](https://…)» in the text. The HTML part shows only the text as a link,
// the plain part «Text: https://…». Bare https:// addresses become links too.
const LINK = /\[([^\]\n]{1,200})\]\((https?:\/\/[^\s)]{1,2000})\)/g;
const BARE = /(^|[\s(])(https?:\/\/[^\s<>()"]{1,2000})/g;
const escHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const plainLinks = (text) => text.replace(LINK, "$1: $2");
export function htmlMail(text) {
  const parts = [];
  let last = 0;
  for (const m of text.matchAll(LINK)) {
    parts.push(bare(escHtml(text.slice(last, m.index))));
    parts.push(`<a href="${escHtml(m[2])}" style="color:#1098AD;font-weight:600">${escHtml(m[1])}</a>`);
    last = (m.index ?? 0) + m[0].length;
  }
  parts.push(bare(escHtml(text.slice(last))));
  const body = parts.join("").replace(/\n/g, "<br>\n");
  return `<!doctype html><html><body style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.5;color:#102A43">${body}</body></html>`;
}
const bare = (html) => html.replace(BARE, (_, pre, url) => `${pre}<a href="${url}" style="color:#1098AD">${url}</a>`);
