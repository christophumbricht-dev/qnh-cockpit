// Uploads the status file of projects without a database of their own (docs/projekt-status.md).
// Runs inside studio-worker.mjs every 5 minutes on the gaming PC; by hand: npm run projekt -- dockside [--upload]
// Stored in QNH Core, table leitstand, row machine = "projekt-<id>" (admins only). Nothing is uploaded when the file has errors.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { checkStatus } from "../src/project/logic.js";

export const PROJECT_FILES = {
  dockside: "C:/QNH/02_Apps/Dockside/docs/cockpit-status.json",
};
export const rowOf = (id) => `projekt-${id}`;

export function read(id) {
  const file = PROJECT_FILES[id];
  if (!file) return { ok: false, errors: [`Unbekanntes Projekt «${id}» (bekannt: ${Object.keys(PROJECT_FILES).join(", ")})`], warnings: [] };
  if (!existsSync(file)) return { ok: false, missing: true, errors: [`Datei fehlt noch: ${file}`], warnings: [] };
  return { file, ...checkStatus(readFileSync(file, "utf8")) };
}

// uploads every valid file whose content differs from the stored one; returns a line per project
export async function uploadProjects(sb, ids = Object.keys(PROJECT_FILES)) {
  const out = [];
  for (const id of ids) {
    const r = read(id);
    if (!r.ok) { if (!r.missing) out.push(`${id}: nicht hochgeladen, ${r.errors.length} Fehler`); continue; }
    const have = await sb.from("leitstand").select("data").eq("machine", rowOf(id)).maybeSingle();
    if (have.error) throw new Error(`projekt ${id}: ${have.error.message}`);
    if (JSON.stringify(have.data?.data) === JSON.stringify(r.status)) continue;
    const { error } = await sb.from("leitstand").upsert({ machine: rowOf(id), data: r.status, updated_at: new Date().toISOString() });
    if (error) throw new Error(`projekt ${id}: ${error.message}`);
    out.push(`${id}: hochgeladen`);
  }
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const todo = ids.length ? ids : Object.keys(PROJECT_FILES);
  let bad = false;
  for (const id of todo) {
    const r = read(id);
    console.log(`${id}: ${r.ok ? "ok" : "FEHLER"}${r.file ? ` (${r.file})` : ""}`);
    for (const e of r.errors) console.log(`  Fehler: ${e}`);
    for (const w of r.warnings ?? []) console.log(`  Hinweis: ${w}`);
    if (r.ok) console.log(`  ${r.status.releases.length} Releases, ${r.status.links.length} Links, ${r.status.schedule.length} Termine, ${r.status.panel?.rounds.length ?? 0} Gremium-Runden, ${r.status.open.length} offene Punkte, ${r.status.milestones.length} Meilensteine, ${r.status.gates.length} Gates`);
    bad ||= !r.ok;
  }
  if (process.argv.includes("--upload") && !bad) {
    const { signedIn } = await import("./qnh-session.mjs");
    for (const l of await uploadProjects(await signedIn(), todo)) console.log(l);
    console.log("Fertig.");
  }
  process.exit(bad ? 1 : 0);
}
