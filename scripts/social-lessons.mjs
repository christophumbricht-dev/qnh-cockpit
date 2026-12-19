// npm run social -- lektion "Titel" [--text "…"] [--beleg "…"] [--quelle eigene|konkurrenz|christoph|test]
// npm run social -- lektion list          the lessons of the Reel-Labor (table reel_lessons) with their status
export async function lessons(sb, a) {
  const [first] = a._ ?? [];
  if (!first || first === "list") {
    const { data, error } = await sb.from("reel_lessons").select("created_at, source, title, status, evidence").order("created_at", { ascending: false }).limit(100);
    if (error) throw new Error(error.message);
    for (const l of data) console.log(`${l.created_at.slice(0, 10)}  ${l.status.padEnd(10)} ${l.source.padEnd(10)} ${l.title}${l.evidence ? `  (${l.evidence})` : ""}`);
    return;
  }
  const source = a.quelle ?? "eigene";
  const row = { title: String(first).slice(0, 160), body: String(a.text ?? "").slice(0, 2000), evidence: String(a.beleg ?? "").slice(0, 500), source };
  const { error } = await sb.from("reel_lessons").insert(row);
  if (error) throw new Error(error.message);
  console.log(`✓ Lektion eingetragen: ${row.title}`);
}
