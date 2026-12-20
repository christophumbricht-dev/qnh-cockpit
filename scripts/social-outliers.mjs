// npm run social -- ausreisser [--tage 7] [--json] [--kanal downwind/instagram]      posts of the watched Instagram channels with 10 times the usual likes or comments
// npm run social -- woche <YYYY-MM-DD> --datei note.md [--kanal …]  save the «Wochen-Auswertung» of that week (any day of it, Markdown)
import { readFileSync } from "node:fs";
import { mondayOf } from "../src/charts.js";
import { channelReels, HOME, outliers, watchedBy } from "../src/social/lab.js";
import { channelArg } from "./social-lessons.mjs";

const must = (r) => { if (r.error) throw new Error(r.error.message); return r.data; };

export async function outlierList(sb, a) {
  const days = Number(a.tage ?? 7);
  if (!(days > 0)) throw new Error("--tage braucht eine Zahl, zum Beispiel 7.");
  const key = channelArg(a).channel ?? HOME;
  const channels = watchedBy(must(await sb.from("competitor_channels").select("*").eq("platform", "instagram").eq("active", true)), key);
  if (!channels.length) { console.log(a.json ? "[]" : `Für ${key} beobachten wir keine Instagram-Kanäle.`); return; }
  const since = new Date(Date.now() - 8 * 864e5).toISOString().slice(0, 10);
  // one channel after the other: a request gives at most 1000 rows
  const parts = await Promise.all(channels.map(async (c) => {
    const videos = must(await sb.from("competitor_videos").select("video_id, competitor_id, title, published_at, permalink").eq("competitor_id", c.id).order("published_at", { ascending: false }).limit(1000));
    const rows = [];
    for (let i = 0; i < videos.length; i += 100) rows.push(...must(await sb.from("competitor_video_days").select("video_id, day, likes, comments").in("video_id", videos.slice(i, i + 100).map((v) => v.video_id)).gte("day", since)));
    return { c, videos, rows };
  }));
  const found = outliers(channels, parts.flatMap((p) => p.videos), parts.flatMap((p) => p.rows), { days });
  if (a.json) { console.log(JSON.stringify(found.map(({ handle, title, published_at, permalink, likes, comments, likeX, commentX, perDay }) => ({ handle, title, published_at, permalink, likes, comments, likeX, commentX, perDay })), null, 1)); return; }
  for (const { c, videos, rows } of parts) {
    const { usual, posts } = channelReels(c.id, videos, rows);
    console.log(`${c.handle}: üblich ${usual.likes ?? "?"} Likes und ${usual.comments ?? "?"} Kommentare, ${posts.filter((p) => p.hit).length} von ${posts.length} Beiträgen bei 10× oder mehr`);
  }
  console.log(`\nAusreisser der letzten ${days} Tage: ${found.length}`);
  for (const p of found) console.log(`${p.published_at.slice(0, 10)}  ${p.handle}  Likes ${p.likes ?? "versteckt"} (${p.likeX?.toFixed(1) ?? "–"}×)  Kommentare ${p.comments ?? 0} (${p.commentX?.toFixed(1) ?? "–"}×)  ${p.title.slice(0, 110)}`);
}

export async function saveWeek(sb, a) {
  const day = a._?.[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? "") || Number.isNaN(Date.parse(day)) || !a.datei) throw new Error("Aufruf: woche <YYYY-MM-DD> --datei note.md");
  const body = readFileSync(a.datei, "utf8").trim();
  if (body.length < 3 || body.length > 8000) throw new Error("Der Text muss zwischen 3 und 8000 Zeichen lang sein.");
  const week = mondayOf(day);
  const { error } = await sb.from("reel_week_notes").upsert({ week, body, updated_at: new Date().toISOString(), ...channelArg(a) });
  if (error) throw new Error(`${error.message} (Migration ${a.kanal ? "20261221100000_reel_lab_channels.sql" : "20261220200000_reel_rules.sql"} eingespielt?)`);
  console.log(`✓ Wochen-Auswertung gespeichert: Woche ab ${week}${a.kanal ? `, ${a.kanal}` : ""}`);
}
