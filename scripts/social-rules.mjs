// npm run social -- regeln    copies the reel rules from C:\QNH\03_Social into the cockpit (table reel_rules, Reel-Labor)
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { section } from "../src/social/rules.js";

const DIR = process.env.QNH_SOCIAL_DIR ?? "C:/QNH/03_Social";
const SHORT = "Muss bei jedem Beitrag";
export function ruleRows(read = (f) => readFileSync(join(DIR, f), "utf8")) {
  const all = read("Abnahme-Regeln.md");
  const short = section(all, SHORT);
  if (!short) throw new Error(`Abschnitt «${SHORT}» fehlt in Abnahme-Regeln.md`);
  return [
    { slug: "kurz", position: 1, title: "Das Wichtigste bei jedem Reel", body: short },
    { slug: "hooks", position: 2, title: "Hook-Regeln", body: read("Hooks.md") },
    { slug: "alle", position: 3, title: "Alle Regeln", body: all },
  ];
}
export async function syncRules(sb) {
  const rows = ruleRows();
  const { data, error } = await sb.from("reel_rules").select("slug, title, body");
  if (error) throw new Error(`${error.message} (Migration 20261220200000_reel_rules.sql eingespielt?)`);
  const had = new Map(data.map((r) => [r.slug, r]));
  const changed = rows.filter((r) => had.get(r.slug)?.body !== r.body || had.get(r.slug)?.title !== r.title);
  if (changed.length) {
    const up = await sb.from("reel_rules").upsert(changed.map((r) => ({ ...r, updated_at: new Date().toISOString() })));
    if (up.error) throw new Error(up.error.message);
  }
  console.log(changed.length ? `✓ Regeln übertragen: ${changed.map((r) => r.title).join(", ")}` : "Regeln sind schon aktuell.");
}
