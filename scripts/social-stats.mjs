// npm run social -- stats [--app downwind|leesidelab] [--days 28] [--json] [--refresh]
// Reads the daily Instagram statistics from QNH Core (tables social_account_stats / social_media_stats).
// --backfill asks social-publish for the missing Instagram account days of the last 30 days (op stats-backfill).
// --refresh first asks social-publish to fetch today's numbers (otherwise the daily job at ~06:23 does it).
import { fail } from "./qnh-session.mjs";
import { HOOK_STATUS, hookMediaIds, hookTests } from "../src/social/hooks.js";

const COLS = [["views", "Views"], ["reach", "Reichw."], ["likes", "Likes"], ["comments", "Komm."], ["saved", "Gesp."], ["shares", "Geteilt"], ["follows", "Follows"]];
const pad = (s, n) => String(s).padEnd(n).slice(0, n);
const num = (v) => (v == null ? "–" : Number.isInteger(v) ? String(v) : v.toFixed(1));

export async function stats(sb, a) {
  const days = Number(a.days ?? 28);
  if (!(days > 0 && days <= 730)) fail("--days zwischen 1 und 730");
  if (a.refresh) {
    const { data, error } = await sb.functions.invoke("social-publish", { body: { op: "stats" } });
    if (error) fail(`Abholen fehlgeschlagen: ${(await error.context?.json?.().catch(() => null))?.error ?? error.message}`);
    for (const r of data?.results ?? []) if (!a.json) console.log(`↻ @${r.account}: ${r.status === "ok" ? `${r.media} Beiträge, ${r.followers ?? "?"} Follower` : r.error}`);
  }
  if (a.backfill) {
    const from = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const { data: accs } = await sb.from("social_accounts").select("id, handle").eq("platform", "instagram").eq("active", true);
    const { data: have } = await sb.from("social_account_stats").select("account_id, day").gte("day", from);
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
    const missing = new Set();
    for (let t = Date.parse(from); ; t += 864e5) {
      const d = new Date(t).toISOString().slice(0, 10);
      if (d >= today) break;
      for (const acc of accs ?? []) if (!(have ?? []).some((h) => h.account_id === acc.id && h.day === d)) missing.add(d);
    }
    if (!missing.size) console.log("Keine fehlenden Tage.");
    else {
      console.log(`Fehlende Tage: ${[...missing].sort().join(", ")}`);
      const { data, error } = await sb.functions.invoke("social-publish", { body: { op: "stats-backfill", days: [...missing] } });
      if (error) fail(`Nachholen fehlgeschlagen: ${(await error.context?.json?.().catch(() => null))?.error ?? error.message}`);
      for (const r of data?.results ?? []) console.log(`↻ @${r.account}: ${r.status === "ok" ? r.note : r.error}`);
    }
  }
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const { data: accounts, error: e1 } = await sb.from("social_accounts").select("id, app_id, handle");
  if (e1) fail(e1.message);
  const chosen = accounts.filter((x) => !a.app || x.app_id === a.app);
  if (!chosen.length) fail(`Kein Konto für «${a.app}». Vorhanden: ${accounts.map((x) => x.app_id).join(", ")}`);
  const ids = chosen.map((x) => x.id);
  // PostgREST returns at most 1'000 rows: page through (10.12.2026, @leesidelab showed media: [] because only the
  // oldest 1'000 rows came back)
  const all = async (query) => {
    const rows = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await query().range(from, from + 999);
      if (error) return { data: null, error };
      rows.push(...data);
      if (data.length < 1000) return { data: rows, error: null };
    }
  };
  const [{ data: accDays, error: e2 }, { data: mediaDays, error: e3 }, { data: posts }, { data: snaps }] = await Promise.all([
    all(() => sb.from("social_account_stats").select("account_id, day, metrics").in("account_id", ids).gte("day", since).order("day").order("account_id")),
    all(() => sb.from("social_media_stats").select("media_id, account_id, day, kind, permalink, caption, posted_at, metrics").in("account_id", ids).gte("day", since).order("day").order("media_id")),
    sb.from("social_posts").select("id, remote_media_id, source, scheduled_at").not("remote_media_id", "is", null),
    all(() => sb.from("social_media_snapshots").select("media_id, slot_h, age_min, metrics").in("account_id", ids).gte("posted_at", since).order("media_id").order("slot_h")),
  ]);
  const curve = (id) => (snaps ?? []).filter((x) => x.media_id === id).map((x) => ({ h: x.slot_h, age_min: x.age_min, ...x.metrics }));
  // hook tests A/B/C (column from migration 20261214100000_social_hook_variants.sql; missing → no hook tests)
  const hookRows = await sb.from("social_posts").select("id, account_id, status, caption, published_at, remote_media_id, hook_variants, hook_results")
    .not("hook_variants", "is", null).in("account_id", ids).gte("scheduled_at", since);
  const hookPosts = hookRows.error ? [] : hookRows.data;
  const hookIds = hookMediaIds(hookPosts);
  if (e2 || e3) fail(/does not exist|could not find/i.test((e2 ?? e3).message) ? "Statistik-Tabellen fehlen – Migration 20261019120000_social_stats.sql einspielen." : (e2 ?? e3).message);

  const out = chosen.map((acc) => {
    const series = accDays.filter((d) => d.account_id === acc.id);
    const last = series.at(-1)?.metrics ?? {};
    const first = series[0]?.metrics ?? {};
    const sum = (k) => series.reduce((s, d) => s + (typeof d.metrics[k] === "number" ? d.metrics[k] : 0), 0);
    // latest snapshot per media item, posted within the period
    const latest = new Map();
    for (const m of mediaDays.filter((x) => x.account_id === acc.id)) latest.set(m.media_id, m);
    const media = [...latest.values()]
      .filter((m) => !hookIds.has(m.media_id))   // the trial reels B/C are listed under hook_tests
      .filter((m) => !m.posted_at || m.posted_at.slice(0, 10) >= since)
      .map((m) => ({ ...m, cockpit: posts?.some((p) => p.remote_media_id === m.media_id) ?? false }))
      .sort((x, y) => String(y.posted_at).localeCompare(String(x.posted_at)));
    return {
      app: acc.app_id, handle: acc.handle, days, since,
      followers: last.followers_count ?? null, followers_change: last.followers_count != null && first.followers_count != null ? last.followers_count - first.followers_count : null,
      totals: { reach: sum("reach"), views: sum("views"), interactions: sum("total_interactions"), profile_links_taps: sum("profile_links_taps"), accounts_engaged_last_day: last.accounts_engaged ?? null },
      follower_series: series.map((d) => [d.day, d.metrics.followers_count ?? null]),
      media: media.map((m) => ({ media_id: m.media_id, posted_at: m.posted_at, kind: m.kind, permalink: m.permalink, caption: m.caption.split("\n")[0].slice(0, 80), via_cockpit: m.cockpit, as_of: m.day, metrics: m.metrics, snapshots: curve(m.media_id) })),
      // per reel with hooks: A/B/C with views, 3-second skip rate (%), average watch time (s), winner or why not yet
      hook_tests: hookTests(hookPosts.filter((p) => p.account_id === acc.id), mediaDays),
    };
  });

  if (a.json) return console.log(JSON.stringify(out, null, 2));
  for (const r of out) {
    console.log(`\n@${r.handle} (${r.app}) · letzte ${r.days} Tage (ab ${r.since})`);
    if (!r.media.length && r.followers == null) { console.log("  noch keine Daten – nach dem ersten Abholen (täglich ~06:23 oder --refresh) erscheinen sie hier"); continue; }
    console.log(`  Follower ${num(r.followers)}${r.followers_change != null ? ` (${r.followers_change >= 0 ? "+" : ""}${r.followers_change})` : ""} · Reichweite ${r.totals.reach} · Views ${r.totals.views} · Interaktionen ${r.totals.interactions} · Link-Taps ${r.totals.profile_links_taps}`);
    console.log(`  ${pad("Datum", 10)} ${pad("Art", 8)} ${COLS.map(([, l]) => pad(l, 7)).join(" ")}  Beitrag`);
    for (const m of r.media) {
      console.log(`  ${pad((m.posted_at ?? "").slice(0, 10), 10)} ${pad(m.kind, 8)} ${COLS.map(([k]) => pad(num(m.metrics[k]), 7)).join(" ")}  ${m.caption}${m.via_cockpit ? "" : " (nicht via Cockpit)"}`);
    }
    for (const t of r.hook_tests) {
      console.log(`\n  Hook-Test: ${t.caption} (${(t.published_at ?? "").slice(0, 10) || "geplant"})`);
      for (const h of t.rows) console.log(`    ${h.label}  Views ${pad(num(h.views), 7)} Wischer 3 s ${pad(h.skip_rate == null ? "–" : `${num(h.skip_rate)} %`, 7)} Ø ${h.avg_watch_s == null ? "–" : `${h.avg_watch_s} s`}  ${h.label === "A" ? "" : HOOK_STATUS[h.status] ?? h.status}${h.error ? ` · ${h.error}` : ""}`);
      console.log(`    → ${t.verdict}`);
    }
  }
}
