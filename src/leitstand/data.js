// Leitstand: the snapshot of the gaming PC (migration 20261220230000_leitstand.sql, scripts/leitstand.mjs) and the
// Instagram numbers of this and last week. Only the columns the page shows (egress).
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import { addDays } from "../finance/calc.js";
import { HOME, ofChannel } from "../social/lab.js";
import * as demo from "./demo.js";
import { monday } from "./logic.js";

const sb = () => client(QNH);
const must = (r) => { if (r.error) throw r.error; return r.data; };

// null = table not there yet or nothing reported
export async function loadSnapshot() {
  if (DEMO) return demo.snapshot();
  const r = await sb().from("leitstand").select("data, updated_at").eq("machine", "gaming").maybeSingle();
  if (r.error && /does not exist|could not find/i.test(r.error.message)) return null;
  return must(r);
}

// only the small part «what runs right now» for «Für dich» (egress: the whole snapshot is some 60 kB)
export async function loadNow() {
  if (DEMO) return demo.now();
  const r = await sb().from("leitstand").select("now:data->now, updated_at").eq("machine", "gaming").maybeSingle();
  if (r.error && /does not exist|could not find/i.test(r.error.message)) return null;
  return must(r);
}

export async function loadWeeks() {
  if (DEMO) return demo.weeks();
  const acc = must(await sb().from("social_accounts").select("id").eq("app_id", "leesidelab").eq("platform", "instagram").maybeSingle());
  if (!acc) return null;
  const from = addDays(monday(), -7), since = new Date(`${addDays(from, -1)}T22:00:00Z`).toISOString();
  const recent = new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10);
  const [reels, snaps, followers, notes] = await Promise.all([
    sb().from("social_media_stats").select("media_id, day, permalink, caption, posted_at, views:metrics->views, skip:metrics->reels_skip_rate, saved:metrics->saved, shares:metrics->shares").eq("account_id", acc.id).eq("kind", "REELS").gte("posted_at", since).gte("day", recent).limit(1000),
    sb().from("social_media_snapshots").select("media_id, slot_h, views:metrics->views").eq("account_id", acc.id).eq("slot_h", 24).gte("posted_at", since).limit(1000),
    sb().from("social_account_stats").select("day, followers:metrics->followers_count").eq("account_id", acc.id).gte("day", addDays(from, -2)).order("day"),
    sb().from("reel_week_notes").select("*").order("week", { ascending: false }).limit(12),
  ]);
  return { reels: must(reels), snaps: snaps.error ? [] : snaps.data, followers: must(followers), note: notes.error ? null : ofChannel(notes.data, HOME)[0] ?? null, notesReady: !notes.error };
}
