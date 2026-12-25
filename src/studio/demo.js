// ?demo: invented studio items (a long video, a reel, a carousel, a photo story, two YouTube Shorts) with markers, kept in memory.
// The videos are not in the repo: the player offers «Video vom PC öffnen» like the real fallback.
import { mondayOf, addDaysIso } from "../social/weekplan.js";
import { withFollowUp } from "./logic.js";

const listeners = new Set();
const emit = () => setTimeout(() => listeners.forEach((f) => f()), 0);
const wait = (v, ms = 100) => new Promise((r) => setTimeout(() => r(structuredClone(v)), ms));
const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());
const mon = mondayOf(today);
let n = 100;
const id = () => `d${++n}`;

const SCENES = [
  { id: "intro", label: "Intro", start: 0, end: 28 }, { id: "rain", label: "Warum der Süden Regen bekommt", start: 28, end: 77 },
  { id: "warm", label: "Warum der Norden warm wird", start: 77, end: 114 }, { id: "pilots", label: "Was es für Piloten heisst", start: 114, end: 149 },
  { id: "case", label: "Unfall Gotthard 2007", start: 149, end: 230 }, { id: "signs", label: "Föhn erkennen", start: 230, end: 277 },
  { id: "check", label: "Checkliste", start: 277, end: 316 }, { id: "outro", label: "Schluss", start: 316, end: 337 },
];
const items = [
  { id: "long", channel: "leesidelab/youtube", format: "video_long", title: "Föhn explained for pilots", slug: "foehn-long", day: addDaysIso(mon, 6), status: "review1", current_version: 1, social_post_id: null },
  { id: "reel", channel: "leesidelab/instagram", format: "reel", title: "Panel Puzzle 1: kalter Motor", slug: "2026-11-08-panel-1", day: addDaysIso(mon, 6), status: "review2", current_version: 2, social_post_id: null },
  { id: "car", channel: "downwind/instagram", format: "carousel", title: "3 Dinge, die dein Papier-Flugbuch nicht kann", slug: "2026-11-04-papier", day: addDaysIso(mon, 2), status: "review1", current_version: 1, social_post_id: null },
  { id: "sto", channel: "leesidelab/instagram", format: "story", title: "Story: drei Fotos vom Säntis", slug: "2026-11-05-story", day: addDaysIso(mon, 3), status: "review1", current_version: 1, social_post_id: null },
  // reels after other channels' hits (badges in the Ablauf, 22.12.2026)
  { id: "cp1", channel: "leesidelab/instagram", format: "reel", title: "Guess the mountain", slug: "demo-copy-aufbau", day: addDaysIso(mon, 2), status: "draft", current_version: 1, social_post_id: null, pitch: "Konkurrenz Aufbau: @example · 26.9.2026 · Guess the mountain · https://www.instagram.com/reel/demo/" },
  { id: "cp2", channel: "leesidelab/instagram", format: "reel", title: "Pilot passed out", slug: "demo-copy-inhalt", day: addDaysIso(mon, 4), status: "review1", current_version: 1, social_post_id: null, pitch: "Konkurrenz Inhalt: @example · 1.12.2026 · Both pilots passed out" },
  // YouTube Shorts: only the two looks (Sichtung 1 = step 3 Video)
  { id: "sh1", channel: "leesidelab/youtube", format: "short", title: "What is the Bise? | Bise, part 1 #Shorts", slug: "yt-short-bise-1", day: addDaysIso(mon, 7), status: "review1", current_version: 1, social_post_id: null },
  { id: "sh2", channel: "leesidelab/youtube", format: "short", title: "Why the Bise is strongest in Geneva | Bise, part 2 #Shorts", slug: "yt-short-bise-2", day: addDaysIso(mon, 9), status: "review1", current_version: 1, social_post_id: null },
  { id: "sh3", channel: "leesidelab/youtube", format: "short", title: "Left or right? Two ways to draw the same horizon #Shorts", slug: "yt-short-horizon", day: addDaysIso(mon, 9), status: "approved", current_version: 1, social_post_id: null },
  // YouTube-Ablauf: one item per step
  { id: "yt1", channel: "leesidelab/youtube", format: "video_long", title: "Wind im Griff 3: Böen beim Aufsetzen", slug: "yt-wind-3", day: addDaysIso(mon, 1), status: "approved", current_version: 2, social_post_id: null },
  { id: "yt2", channel: "leesidelab/youtube", format: "video_long", title: "Woher kommt das Wetter? Die Bise", slug: "yt-bise", day: addDaysIso(mon, 10), status: "work", current_version: 1, social_post_id: null },
  { id: "yt3", channel: "leesidelab/youtube", format: "video_long", title: "Mountain waves explained", slug: "yt-waves", day: addDaysIso(mon, 13), status: "draft_done", current_version: 1, social_post_id: null, pitch: "Lee waves in 3D, rotor, the Andermatt accident as the case." },
  { id: "yt4", channel: "leesidelab/youtube", format: "video_long", title: "Thermik am Morgen", slug: "yt-thermik", day: addDaysIso(mon, 16), status: "draft", current_version: 1, social_post_id: null, pitch: "Why the first thermals start over dry fields and rocks, and when they are strong enough." },
  { id: "yt5", channel: "leesidelab/youtube", format: "video_long", title: "Nebel im Mittelland", slug: "yt-nebel", day: addDaysIso(mon, 23), status: "idea", current_version: 1, social_post_id: null, pitch: "Hochnebel over the Swiss plateau: how it forms in autumn, why it stays all day, what it means for VFR." },
  { id: "yt6", channel: "leesidelab/youtube", format: "video_long", title: "Gewitter im Jura", slug: "yt-gewitter", day: addDaysIso(mon, 25), status: "idea", current_version: 1, social_post_id: null, pitch: "Afternoon thunderstorms along the Jura: where they start and how to see them early." },
];
const versions = [
  { id: "v1", item_id: "long", version: 1, source: { kind: "r2", key: "studio/foehn-long/v1/video.mp4", bytes: 223290282 }, scenes: SCENES, fps: 30, duration: 337,
    meta: { titles: ["Föhn explained for pilots", "Why the north gets 8 °C warmer: föhn for pilots"], thumbnails: [], description: "Föhn in 3D: why the south gets the rain …",
      chapters: SCENES.map((s) => `${Math.floor(s.start / 60)}:${String(s.start % 60).padStart(2, "0")} ${s.label}`).join("\n"), shorts: [], assumptions: ["Musik gleichmässig −15 dB unter der Stimme", "Ortsnamen bleiben (Entscheid 28.10.)"],
      thumbnails: [{ path: "logos/leesidelab.svg" }, { name: "thumb_b.jpg" }] } },
  { id: "v2", item_id: "reel", version: 1, source: { kind: "storage", path: "demo/panel1.mp4" }, scenes: [], fps: 30, duration: 18.5, meta: { caption: "Oil pressure high, oil temp low. What's going on? 👇" } },
  { id: "v3", item_id: "reel", version: 2, source: { kind: "storage", path: "demo/panel1.mp4" }, scenes: [], fps: 30, duration: 18.5, meta: { caption: "Oil pressure high, oil temp low. What's going on? 👇", assumptions: ["Ölanzeigen 12 mm vom Höhenmesser"],
      // hook test: two other starts of the same reel, the studio shows only their first seconds after A
      hooks: [{ label: "B", path: "demo/panel1-b.mp4", hook_seconds: 3.5 }, { label: "C", path: "demo/panel1-c.mp4", hook_seconds: 2.8 }] } },
  { id: "v5", item_id: "yt4", version: 1, source: { kind: "local", name: "yt-thermik/v1/video.mp4" }, scenes: [{ id: "a", label: "Morgens", start: 0, end: 12 }, { id: "b", label: "Felder und Fels", start: 12, end: 30 }], fps: 30, duration: 30,
    meta: { caption: "Entwurf mit Windows-Stimme", assumptions: ["Entwurf: Stimme Microsoft Zira, Bilder als Skizzen"] } },
  { id: "v4", item_id: "car", version: 1, source: { kind: "storage", pages: ["logos/downwind.svg", "logos/leesidelab.svg", "logos/wolkenhof.svg"] }, scenes: [], meta: { caption: "3 Dinge, die dein Papier-Flugbuch nicht kann 👇" } },
  { id: "v6", item_id: "sto", version: 1, source: { kind: "storage", pages: ["logos/leesidelab.svg", "logos/downwind.svg", "logos/wolkenhof.svg"] }, scenes: [], meta: {} },
];
const markers = [
  { id: id(), item_id: "long", version: 1, at: 160.4, scene_id: "case", offset_s: 11.4, x: 52, y: 38, target: "medium", category: "picture", body: "Wolkendecke wirkt zu flach, etwas mehr Tiefe?", status: "draft", created_at: "2026-10-28T10:00:00Z" },
  { id: id(), item_id: "reel", version: 1, at: 6.2, scene_id: null, offset_s: null, x: 60, y: 30, target: "medium", category: "picture", body: "Ölanzeigen überschneiden sich mit dem Höhenmesser", status: "done", note: "Ölanzeigen 12 mm nach rechts, Prüfung im Modell", scope: "all", rule: "Instrumente, Schrauben und Ringe mindestens 4 mm Abstand", done_version: 2, created_at: "2026-10-26T09:00:00Z" },
  { id: id(), item_id: "reel", version: 1, at: null, target: "caption", category: "text", body: "Kein Strich als Satzzeichen", status: "done", note: "Strich durch Punkt ersetzt", scope: "all", rule: "Keine Striche als Satzzeichen", done_version: 2, created_at: "2026-10-26T09:01:00Z" },
];

const requests = [{ id: "q1", item_id: "yt3", kind: "voice", title: "Vertonen: Mountain waves explained", body: "Lee waves form when stable air flows over a ridge …", sentences: 18, credits: 1700, status: "pending", created_at: "2026-10-28T07:40:00Z" }];
const channels = { "leesidelab/instagram": { handle: "beispiel_lab", followers: 1240 }, "downwind/instagram": { handle: "beispiel_app", followers: 320 } };
// Prognose gegen Wirklichkeit (panel.js): aired reels with a panel note and their numbers (invented)
const NOTED = [[5.4, 34], [5.9, 37], [6.2, 41], [6.4, 39], [6.7, 47], [6.9, 45], [7.1, 52], [7.3, 50], [7.5, 56], [7.8, 59], [8.0, 57], [8.3, 63], [5.8, 68], [8.1, 38]];
const panelStats = new Map();
NOTED.forEach(([note, hold], k) => {
  const item = { id: `pn${k}`, channel: "leesidelab/instagram", format: "reel", title: k === 12 ? "Andermatt: only 83 hp" : k === 13 ? "Why does a glider fly higher?" : `Demo-Reel ${k + 1}`, slug: `demo-panel-${k}`, day: addDaysIso(today, -9 - k * 2), status: "approved", current_version: 1, social_post_id: `pp${k}` };
  items.push(item);
  versions.push({ id: `pv${k}`, item_id: item.id, version: 1, source: {}, scenes: [], meta: { panel: { mittel: note } } });
  panelStats.set(item.social_post_id, { skip: 100 - hold, views: 1000 + k * 300 });
});
export const load = () => wait({ items, versions, markers, requests, channels, panelStats });
export async function answerRequest(qid, status, answer) { Object.assign(requests.find((q) => q.id === qid), { status, answer, decided_at: new Date().toISOString() }); emit(); }
// demo media: pictures from public/, no videos (the player offers the PC file)
export const url = (source) => (source?.path && !/\.mp4$/.test(source.path) ? source.path : null);
export async function saveMarker(m) {
  const row = m.id ? Object.assign(markers.find((x) => x.id === m.id), m) : { id: id(), status: "draft", created_at: new Date().toISOString(), ...m };
  if (!m.id) markers.push(row);
  emit();
  return structuredClone(row);
}
export async function deleteMarker(mid) { markers.splice(markers.findIndex((x) => x.id === mid), 1); emit(); }
export async function judgeMarker(mid, status) { markers.find((x) => x.id === mid).status = status; emit(); }
export async function followUpMarker(mid, text) { const m = markers.find((x) => x.id === mid); m.status = "not_yet"; m.body = withFollowUp(m.body, text); emit(); }
export async function finishReview(iid, next = "work") {
  for (const m of markers) if (m.item_id === iid && m.status === "draft") m.status = "open";
  items.find((i) => i.id === iid).status = next;
  emit();
}
export async function setItem(iid, patch) { Object.assign(items.find((i) => i.id === iid), patch); emit(); }
export async function setVersionMeta(vid, meta) { versions.find((v) => v.id === vid).meta = meta; emit(); }
export function subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
