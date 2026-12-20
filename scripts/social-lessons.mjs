// npm run social -- lektion "Titel" [--text "…"] [--beleg "…"] [--quelle eigene|konkurrenz|christoph|test] [--kanal downwind/instagram]
// npm run social -- lektion list          the lessons of the Reel-Labor (table reel_lessons) with their status
import { HOME } from "../src/social/lab.js";

// «--kanal app/platform», Leeside without it. Leeside rows leave the column out: that works before the migration too.
export function channelArg(a) {
  if (a.kanal == null) return {};
  if (!/^[a-z0-9-]{2,30}\/(instagram|youtube|facebook)$/.test(a.kanal)) throw new Error("--kanal wie downwind/instagram angeben.");
  return a.kanal === HOME ? {} : { channel: a.kanal };
}
export async function lessons(sb, a) {
  const [first] = a._ ?? [];
  if (!first || first === "list") {
    const { data, error } = await sb.from("reel_lessons").select("*").order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    for (const l of data) console.log(`${l.created_at.slice(0, 10)}  ${l.status.padEnd(10)} ${l.source.padEnd(10)} ${l.channel && l.channel !== HOME ? `[${l.channel}] ` : ""}${l.title}${l.evidence ? `  (${l.evidence})` : ""}`);
    return;
  }
  const source = a.quelle ?? "eigene";
  const row = { title: String(first).slice(0, 160), body: String(a.text ?? "").slice(0, 2000), evidence: String(a.beleg ?? "").slice(0, 500), source, ...channelArg(a) };
  const { error } = await sb.from("reel_lessons").insert(row);
  if (error) throw new Error(error.message);
  console.log(`✓ Lektion eingetragen: ${row.title}`);
}
