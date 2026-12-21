// Briefing points in QNH Core (studio_requests, admins only). Pictures: private bucket «finance», folder briefing/.
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import { PREFIX, answerPatch, wishRow } from "./logic.js";
import * as demo from "./demo.js";

const sb = () => client(QNH);
const must = (r) => { if (r.error) throw r.error; return r.data; };

export async function load() {
  if (DEMO) return demo.load();
  const since = new Date(Date.now() - 2 * 864e5).toISOString();
  return must(await sb().from("studio_requests").select("id, title, body, status, answer, decided_at").eq("kind", "other").like("body", `${PREFIX}%`).gte("created_at", since).order("created_at").limit(60));
}
// only while the chats have not picked it up (then the row is «done»)
export async function answer(id, kind, note) {
  const patch = { ...answerPatch(kind, note), decided_at: new Date().toISOString() };
  if (DEMO) return demo.answer(id, patch);
  const rows = must(await sb().from("studio_requests").update(patch).eq("id", id).neq("status", "done").select("id"));
  if (!rows.length) throw new Error("Dieser Punkt ist schon in Arbeit. Schreib die Änderung unten bei «Noch etwas?».");
}
export async function addWish(briefing, text) {
  const row = { ...wishRow(briefing, text), decided_at: new Date().toISOString() };
  if (DEMO) return demo.addWish(row);
  must(await sb().from("studio_requests").insert(row));
}
export async function imageUrl(path) {
  if (DEMO) return demo.imageUrl;
  return must(await sb().storage.from("finance").createSignedUrl(path, 3600)).signedUrl;
}
export function subscribe(onChange) {
  if (DEMO) return demo.subscribe(onChange);
  const ch = sb().channel("briefing").on("postgres_changes", { event: "*", schema: "public", table: "studio_requests" }, onChange).subscribe();
  return () => sb().removeChannel(ch);
}
