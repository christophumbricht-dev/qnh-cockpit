// Invented sample clubs for ?demo (no real clubs or people).
const at = (days) => new Date(Date.now() - days * 864e5).toISOString();
let rows = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Turnverein Beispielwil", active: false, ig_user_id: null, ig_username: null, created_at: at(0.2),
    profile: { angebot: "Geräteturnen für Kinder ab 6, Jugendriege, Männerriege am Donnerstag. Jedes Jahr im Juni das Turnfest auf dem Schulhausplatz.", ort: "Beispielwil AG", instagram: "@tv_beispielwil_demo" } },
  { id: "00000000-0000-4000-8000-000000000002", name: "Musikgesellschaft Musterdorf", active: false, ig_user_id: null, ig_username: null, created_at: at(1.4), profile: {} },
  { id: "00000000-0000-4000-8000-000000000003", name: "FC Musterdorf", active: true, ig_user_id: "1784", ig_username: "fc_musterdorf_demo", token_expires_at: at(-5), monthly_budget_usd: 3, created_at: at(12),
    profile: { angebot: "Fussball für alle Altersstufen.", ort: "Musterdorf" } },
  { id: "00000000-0000-4000-8000-000000000004", name: "Samariterverein Beispielwil", active: true, ig_user_id: null, ig_username: null, monthly_budget_usd: 3, created_at: at(20), profile: { ort: "Beispielwil AG" } },
];
rows.push({ id: "00000000-0000-4000-8000-000000000005", name: "Jodlerclub Beispielberg", active: false, ig_user_id: null, ig_username: null, created_at: at(30), profile: { blocked: true } });
const emails = {
  "00000000-0000-4000-8000-000000000001": ["praesidium@example.ch"],
  "00000000-0000-4000-8000-000000000002": ["anna.beispiel@example.ch", "?"],
  "00000000-0000-4000-8000-000000000003": ["info@example.ch"],
  "00000000-0000-4000-8000-000000000004": ["kurse@example.ch"],
};
const posts = [
  { id: "p1", tenant_id: "00000000-0000-4000-8000-000000000003", status: "failed", format: "post", scheduled_at: at(0.5), updated_at: at(0.4), last_error: "Das Bild hat ein Format, das Instagram nicht annimmt." },
];
// this month's AI costs: the Samariterverein is close to its budget
const usage = [
  { tenant_id: "00000000-0000-4000-8000-000000000003", cost_usd: 0.42, at: at(0) },
  { tenant_id: "00000000-0000-4000-8000-000000000004", cost_usd: 2.81, at: at(0) },
];
const copy = (r) => JSON.parse(JSON.stringify(r));
export const clubs = async () => ({ rows: rows.map(copy), emails: copy(emails), emailError: null, posts: copy(posts), usage: copy(usage), extraError: null });
export async function setActive(id, active) {
  rows = rows.map((t) => (t.id === id ? { ...t, active, profile: { ...t.profile, blocked: !active } } : t));
  return { tenant_id: id, active };
}
