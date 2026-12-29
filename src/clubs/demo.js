// Invented sample clubs for ?demo (no real clubs or people).
const at = (days) => new Date(Date.now() - days * 864e5).toISOString();
let rows = [
  { id: "00000000-0000-4000-8000-000000000001", name: "Turnverein Beispielwil", active: false, ig_user_id: null, ig_username: null, created_at: at(0.2),
    profile: { angebot: "Geräteturnen für Kinder ab 6, Jugendriege, Männerriege am Donnerstag. Jedes Jahr im Juni das Turnfest auf dem Schulhausplatz.", ort: "Beispielwil AG" } },
  { id: "00000000-0000-4000-8000-000000000002", name: "Musikgesellschaft Musterdorf", active: false, ig_user_id: null, ig_username: null, created_at: at(1.4), profile: {} },
  { id: "00000000-0000-4000-8000-000000000003", name: "FC Musterdorf", active: true, ig_user_id: "1784", ig_username: "fc_musterdorf_demo", created_at: at(12),
    profile: { angebot: "Fussball für alle Altersstufen.", ort: "Musterdorf" } },
  { id: "00000000-0000-4000-8000-000000000004", name: "Samariterverein Beispielwil", active: true, ig_user_id: null, ig_username: null, created_at: at(20), profile: { ort: "Beispielwil AG" } },
];
const emails = {
  "00000000-0000-4000-8000-000000000001": ["praesidium@example.ch"],
  "00000000-0000-4000-8000-000000000002": ["anna.beispiel@example.ch", "?"],
  "00000000-0000-4000-8000-000000000003": ["info@example.ch"],
  "00000000-0000-4000-8000-000000000004": ["kurse@example.ch"],
};
const copy = (r) => JSON.parse(JSON.stringify(r));
export const clubs = async () => ({ rows: rows.map(copy), emails: copy(emails), emailError: null });
export async function setActive(id, active) {
  rows = rows.map((t) => (t.id === id ? { ...t, active } : t));
  return { tenant_id: id, active };
}
