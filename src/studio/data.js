// Digital Studio data in QNH Core (migration 20261028100000_studio.sql). Admins only – the database decides.
// Media: Social bucket (reels, carousels), Cloudflare R2 through the function studio-media (long videos), or a
// file Christoph opens from the PC (fallback, nothing stored).
import { DEMO, client } from "../api.js";
import { QNH } from "../apps.js";
import { mediaUrl as socialUrl } from "../social/data.js";
import * as demo from "./demo.js";
import { LIST_META, keepMeta, lightVersion, withFollowUp } from "./logic.js";
import { afterReview } from "./pipeline.js";

const sb = () => client(QNH);
const must = (r) => { if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.data; };
// how far back the studio loads: the 4-week block may start a week back, the overview a month back
export const LOAD_DAYS_BACK = 45;
const swissToday = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" }).format(new Date());

// null = not set up yet (migration missing). One request: the items of the window (and those without a day) with
// their versions and markers embedded, so the request never grows with a list of ids.
// Egress (19.12.2026): studio_versions.meta is 2.8 of the 4 MB of a studio load, almost all of it Claude's assumptions,
// captions and descriptions that only the opened post shows. The list loads the columns below and from meta only the
// small keys the overview, the hooks and the R2 count need (metaFull false); the opened post gets its versions'
// whole meta through loadMeta (ui.js ensureMeta) before it is shown, changed or approved.
// A new column of studio_versions must be added to VERSION_COLS.
const VERSION_COLS = ["id", "item_id", "version", "source", "scenes", "fps", "duration", "hash", "created_at"];
const LIST_VERSION_COLS = [...VERSION_COLS, ...LIST_META.map((k) => `m_${k}:meta->${k}`)].join(",");
// one key of a version's meta (Christoph's choice of title / picture): merged into the meta as it is in the database now
export async function setVersionMetaKey(id, key, value) {
  const row = must(await sb().from("studio_versions").select("meta").eq("id", id).single());
  must(await sb().from("studio_versions").update({ meta: { ...(row.meta ?? {}), [key]: value } }).eq("id", id));
}
// the whole meta of all versions of one post → Map version id → meta
export async function loadMeta(itemId) {
  if (DEMO) return new Map();
  const rows = must(await sb().from("studio_versions").select("id, meta").eq("item_id", itemId));
  return new Map(rows.map((r) => [r.id, r.meta ?? {}]));
}
const windowStart = () => new Date(Date.parse(`${swissToday()}T12:00:00Z`) - LOAD_DAYS_BACK * 864e5).toISOString().slice(0, 10);
export async function loadStudio() {
  if (DEMO) return demo.load();
  const from = windowStart();
  const query = (versionCols) => sb().from("studio_items").select(`*, studio_versions(${versionCols}), studio_markers(*)`)
    .or(`day.gte.${from},day.is.null`).order("day", { ascending: true, nullsFirst: false }).limit(1000);
  let [r, runs] = await Promise.all([query(LIST_VERSION_COLS), loadRuns()]);
  if (r.error && /does not exist|could not find/i.test(r.error.message)) return null;
  if (r.error) r = await query("*");   // the light list was refused (e.g. a renamed column): the whole rows as before
  const rows = must(r);
  const versions = [], markers = [];
  const items = rows.map(({ studio_versions: v = [], studio_markers: m = [], ...item }) => { versions.push(...v.map(lightVersion)); markers.push(...m); return item; });
  markers.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return { items, versions, markers, ...runs };
}

// Egress (19.12.2026): a whole studio load is about 4 MB (studio_versions.meta alone 2.8 MB). A marker set or judged,
// or a run / question changed, reloads only that part (about 80 KB / 20 KB). Same window as loadStudio.
// → the markers, sorted like loadStudio; null in the demo or on an error (the caller then loads everything)
export async function loadMarkers() {
  if (DEMO) return null;
  const r = await sb().from("studio_markers").select("*, studio_items!inner(day)")
    .or(`day.gte.${windowStart()},day.is.null`, { referencedTable: "studio_items" }).limit(5000);
  if (r.error) return null;
  const markers = r.data.map(({ studio_items: _item, ...m }) => m);
  markers.sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  return markers;
}

// Claude in the background (migration 20261028200000_studio_jobs.sql): the last runs and the open questions.
// runsReady false = migration not there yet (the card then explains it).
export async function loadRuns() {
  const [jobs, requests] = await Promise.all([
    sb().from("studio_jobs").select("*").order("requested_at", { ascending: false }).limit(5),
    sb().from("studio_requests").select("*").in("status", ["pending", "approved"]).order("created_at").limit(50),
  ]);
  if ((jobs.error || requests.error) && /does not exist|could not find/i.test((jobs.error ?? requests.error).message)) return { jobs: [], requests: [], runsReady: false };
  return { jobs: must(jobs), requests: must(requests), runsReady: true };
}
// «Claude jetzt starten»: one waiting run at most (the database refuses a second one)
export async function startRun(note = "") {
  if (DEMO) return demo.startRun(note);
  const r = await sb().from("studio_jobs").insert({ trigger: "button", note: note || null });
  if (r.error && /duplicate|unique/i.test(r.error.message)) return false;
  must(r);
  return true;
}
// Christoph's answer to a question (voicing): approved | declined
export async function answerRequest(id, status, answer = "") {
  if (DEMO) return demo.answerRequest(id, status, answer);
  must(await sb().from("studio_requests").update({ status, answer: answer || null, decided_at: new Date().toISOString() }).eq("id", id).eq("status", "pending"));
}

const r2Cache = new Map();   // key → { url, until }
export const forgetMedia = (source) => { if (source?.key) r2Cache.delete(source.key); };
// → playable URL or null (null: open the file from the PC)
export async function mediaUrl(source) {
  if (!source) return null;
  if (DEMO) return demo.url(source);
  if (source.kind === "storage" && source.path) return socialUrl(source.path);
  if (source.kind === "r2" && source.key) {
    const hit = r2Cache.get(source.key);
    if (hit && hit.until > Date.now()) return hit.url;
    try {
      const { data, error } = await sb().functions.invoke("studio-media", { body: { key: source.key } });
      if (error || !data?.url) return null;
      r2Cache.set(source.key, { url: data.url, until: Date.now() + (data.expires_in - 120) * 1000 });
      return data.url;
    } catch { return null; }
  }
  return null;
}
// carousel pages / pictures → URLs
export const pageUrls = (source) => (source?.pages ?? []).map((p) => (DEMO ? demo.url({ path: p }) : socialUrl(p)));

const MARKER_FIELDS = ["item_id", "version", "at", "page", "scene_id", "offset_s", "x", "y", "target", "category", "body", "status", "variant"];
export async function saveMarker(m) {
  if (DEMO) return demo.saveMarker(m);
  const row = Object.fromEntries(MARKER_FIELDS.filter((k) => k in m && (k !== "variant" || m.variant)).map((k) => [k, m[k]]));
  const write = (r) => (m.id ? sb().from("studio_markers").update(r).eq("id", m.id).select().single() : sb().from("studio_markers").insert(r).select().single());
  const res = await write(row);
  // a marker on Hook B/C before the migration 20261214100000_social_hook_variants.sql: the hook goes into the text
  if (res.error && row.variant && /variant/i.test(res.error.message)) {
    const { variant, ...rest } = row;
    return must(await write({ ...rest, body: String(rest.body ?? "").startsWith(`[Hook ${variant}]`) ? rest.body : `[Hook ${variant}] ${rest.body ?? ""}` }));
  }
  return must(res);
}
export async function deleteMarker(id) {
  if (DEMO) return demo.deleteMarker(id);
  must(await sb().from("studio_markers").delete().eq("id", id));
}
// Christoph's verdict in Sichtung 2: ok | not_yet
export async function judgeMarker(id, status) {
  if (DEMO) return demo.judgeMarker(id, status);
  must(await sb().from("studio_markers").update({ status }).eq("id", id));
}
// «noch nicht» with a new comment (appended to the marker text, see withFollowUp)
export async function followUpMarker(id, text) {
  if (DEMO) return demo.followUpMarker(id, text);
  const m = must(await sb().from("studio_markers").select("body").eq("id", id).single());
  must(await sb().from("studio_markers").update({ status: "not_yet", body: withFollowUp(m.body, text) }).eq("id", id));
}
// «Sichtung abschliessen»: the item moves on first (only from the status Christoph was looking at, so a second
// click or another device does nothing), then his drafts become open for Claude
export async function finishReview(item) {
  if (DEMO) return demo.finishReview(item.id, afterReview(item.status));
  const moved = must(await sb().from("studio_items").update({ status: afterReview(item.status) }).eq("id", item.id).eq("status", item.status).select("id"));
  if (!moved.length) return;
  must(await sb().from("studio_markers").update({ status: "open" }).eq("item_id", item.id).eq("status", "draft"));
}
// the idea: ok (Claude makes the draft) or dropped with a note (Claude proposes another one)
export async function judgeIdea(item, ok, note = "") {
  const patch = { status: ok ? "idea_ok" : "dropped", idea_note: note || null };
  if (DEMO) return demo.setItem(item.id, patch);
  must(await sb().from("studio_items").update(patch).eq("id", item.id).eq("status", "idea"));
}
export async function setItem(id, patch) {
  if (DEMO) return demo.setItem(id, patch);
  must(await sb().from("studio_items").update(patch).eq("id", id));
}
export const DEMO_MODE = DEMO;
export { keepMeta };
// Christoph's choice of title / thumbnail (chosen_title, chosen_thumbnail) lives in the version's meta
export async function setVersionMeta(id, meta) {
  if (DEMO) return demo.setVersionMeta(id, meta);
  must(await sb().from("studio_versions").update({ meta }).eq("id", id));
}

export function subscribe(onChange) {
  if (DEMO) return demo.subscribe(onChange);
  const ch = sb().channel("studio").on("postgres_changes", { event: "*", schema: "public", table: "studio_markers" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "studio_items" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "studio_versions" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "studio_jobs" }, onChange)
    .on("postgres_changes", { event: "*", schema: "public", table: "studio_requests" }, onChange).subscribe();
  return () => sb().removeChannel(ch);
}
