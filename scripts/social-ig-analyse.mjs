// npm run social -- ig-analyse <instagram-name> [--max 1000] [--json] [--out datei.json]
// All public posts of one other Instagram account (op ig-analyse of social-publish, Business Discovery).
// Read only: the function stores nothing. Likes and comment counts only; comment texts are not available.
import { writeFileSync } from "node:fs";

export async function igAnalyse(sb, a) {
  const username = String(a._?.[0] ?? "").replace(/^@/, "");
  if (!username) throw new Error("Instagram-Name fehlt: npm run social -- ig-analyse piloteautrement");
  const { data, error } = await sb.functions.invoke("social-publish", { body: { op: "ig-analyse", username, max: Number(a.max) || 1000 } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* keep message */ }
    throw new Error(msg);
  }
  if (a.out) writeFileSync(a.out, JSON.stringify(data, null, 2));
  if (a.json) return console.log(JSON.stringify(data, null, 2));
  const m = data.media ?? [];
  console.log(`@${data.username} (${data.name}): ${data.followers_count ?? "?"} Follower, ${data.media_count ?? "?"} Beiträge, geladen ${m.length}${data.complete ? "" : " (nicht vollständig)"}`);
  const top = [...m].sort((x, y) => (y.like_count ?? 0) - (x.like_count ?? 0)).slice(0, 15);
  for (const p of top) console.log(`  ${String(p.like_count ?? "?").padStart(7)} ♥ ${String(p.comments_count ?? "?").padStart(5)} 💬  ${p.timestamp.slice(0, 10)}  ${p.media_product_type || p.media_type}  ${p.caption.replace(/\s+/g, " ").slice(0, 70)}\n          ${p.permalink}`);
}
