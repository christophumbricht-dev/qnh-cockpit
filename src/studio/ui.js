// Cockpit page «Digital Studio» (#studio): Christoph looks at every post at most twice. Sichtung 1: the finished
// post with everything, markers on time/page/spot and on the texts. Claude works through them (npm run studio).
// Sichtung 2: the new version with Claude's notes, ok / noch nicht per marker, «Freigeben» = the Social approval.
// The <video> element lives outside the re-rendered HTML and is put back into its slot after every render, so
// playback is not interrupted; time and playhead are updated directly, not by re-rendering.
import { quietReload } from "../refresh.js";
import { esc } from "../format.js";
import * as data from "./data.js";
import { canShareFiles, downloadFiles, fetchFile, fileName, sizeText } from "./save.js";
import { CATEGORIES, MARKER_STATUS, splitFollowUps, R2_FREE_BYTES, SCOPES, STATUS, TARGETS, anchor, arrowStep, chosenPatch, fmtGB, fmtTime, isPages, keyAction, markersFor, openCount, r2Flag, r2Usage, remap, roundOrder, sceneAt, sceneJump, sortMarkers } from "./logic.js";
import { WEEKPLAN, WEEK_DAYS, addDaysIso, mondayOf } from "../social/weekplan.js";
import { parseBorrow } from "../social/lab.js";
import { FLOW_CHANNELS, FLOW_DAYS, MIN_POINTS, STATIONS, fliessband, prognose, prognosePoints } from "./panel.js";
import { BLOCK_ROWS, DEADLINE_DAYS, LOOKING, PIPELINE_CHANNELS, STEPS, cellColor, christophsTurn, deadline, inPipeline, isLate, isTestReel, phaseOf, pipelineBlock, usualTimes, weekRows, weekSummary } from "./pipeline.js";

const CHANNEL_NAME = { "leesidelab/instagram": "Leeside · Instagram", "leesidelab/youtube": "Zeitkacheln · YouTube", "downwind/instagram": "Downwind · Instagram", "wolkenhof/youtube": "Wolkenhof · YouTube", "airspaceunfolded/youtube": "Airspace Unfolded · YouTube" };
// head of a channel in the Ablauf block: logo, name, platform (Christoph 22.12.2026: Vorschlag 2 mit Logo)
const CHANNEL_HEAD = {
  "leesidelab/instagram": { name: "Leeside Lab", platform: "Instagram", logo: "/logos/leesidelab.svg" },
  "leesidelab/youtube": { name: "Zeitkacheln", platform: "YouTube", logo: "/logos/zeitkacheln.svg" },
  "downwind/instagram": { name: "Downwind", platform: "Instagram", logo: "/logos/downwind.svg" },
  "wolkenhof/youtube": { name: "Flughafen Wolkenhof", platform: "YouTube", logo: "/logos/wolkenhof.svg" },
  "airspaceunfolded/youtube": { name: "Airspace Unfolded", platform: "YouTube", logo: "/logos/airspaceunfolded.svg" },
};
const FORMAT_NAME = { video_long: "Langes Video", reel: "Reel", short: "Short", carousel: "Karussell", image: "Bild", story: "Story" };
// one formatter, and the day cached for a minute: today() runs for every card and cell of a render
const ZURICH_DAY = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Zurich" });
let todayCache = { at: 0, day: "" };
const today = () => { const now = Date.now(); if (now - todayCache.at > 60_000) todayCache = { at: now, day: ZURICH_DAY.format(new Date(now)) }; return todayCache.day; };
// playback speed in steps of 25 % (Christoph 29.10.2026: «−25 % / +25 %»). Every video starts at 100 %: a remembered slow
// or fast speed silenced the next video (Safari plays no sound below 50 % or above 200 %; «Ton startet nicht immer»)
const RATE_STEP = 0.25, RATE_MIN = 0.25, RATE_MAX = 3;
const clampRate = (r) => Math.min(RATE_MAX, Math.max(RATE_MIN, Math.round(r / RATE_STEP) * RATE_STEP));
const HM = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", hour: "2-digit", minute: "2-digit" });
const dm = (iso) => (iso ? `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.` : "ohne Tag");

export function createStudio({ S, render, toast, errorText, approvePost, withdrawPost = async () => {}, handleFor = (c) => c.split("/")[0], openDay = () => {}, postTime = () => null }) {
  S.studio = { value: undefined, loading: false, error: null, itemId: null, round: null, page: 0, form: null, filter: "all", local: {}, urls: {}, mediaFor: null, save: null, hook: null };
  const st = () => S.studio;
  let unsubscribe = null, again = false, ownWriteAt = 0, busy = false;
  // realtime from elsewhere: one reload per 2 s, none while the page is hidden (egress 19.12.2026)
  const remoteAll = quietReload(() => load(true));
  const remoteMarkers = quietReload(() => loadPart("markers"));
  const remoteRuns = quietReload(() => loadPart("runs"));
  // per load: versions by item (sorted), open marker counts by item, R2 usage
  let index = { versions: new Map(), open: new Map(), r2: { bytes: 0, files: 0 } };
  const video = document.createElement("video");
  video.playsInline = true;
  // the opened video buffers ahead, so sound and picture start together instead of stuttering while the first
  // seconds still come from R2 (the iPhone decides on its own)
  video.preload = "auto";
  video.className = "st-video";
  video.muted = false;
  video.volume = 1;
  let rate = 1;
  // the browser resets the speed when a new file is loaded
  video.addEventListener("loadedmetadata", () => { video.playbackRate = rate; });
  video.addEventListener("error", async () => {
    const it = item(), ver = it && current(it);
    if (!ver || hookOf(ver) || ver.source?.kind !== "r2" || st().local[ver.id] || video.dataset.retried === ver.id) return;
    video.dataset.retried = ver.id;
    const at = video.currentTime;
    data.forgetMedia(ver.source);
    const url = await data.mediaUrl(ver.source);
    if (url && st().mediaFor === ver.id) { st().urls[ver.id] = url; video.src = url; video.currentTime = at; }
  });

  // ---------- data ----------
  // a reload asked for while one runs is not lost: it runs once more right after
  async function load(force = false) {
    if (st().loading) { if (force) again = true; return; }
    if (st().value !== undefined && !force) return;
    st().loading = true;
    try {
      const before = st().value?.versions;
      st().value = await data.loadStudio();
      if (st().value?.versions) st().value.versions = data.keepMeta(st().value.versions, before);
      st().error = null;
      metaFailed.clear();
      buildIndex();
      // realtime: reload half a second after a change, but not for the echo of Christoph's own click (already reloaded)
      if (st().value && !unsubscribe) unsubscribe = data.subscribe((change) => {
        if (Date.now() - ownWriteAt < 2500) return;
        const table = change?.table;
        (table === "studio_markers" ? remoteMarkers : table === "studio_requests" ? remoteRuns : remoteAll)();
      });
    } catch (err) { st().error = err; }
    st().loading = false;
    if (again) { again = false; return load(true); }
    if (!document.activeElement?.closest?.(".st-form")) render();
  }
  function buildIndex() {
    const v = st().value;
    const versions = new Map(), open = new Map();
    for (const x of v?.versions ?? []) (versions.get(x.item_id) ?? versions.set(x.item_id, []).get(x.item_id)).push(x);
    for (const list of versions.values()) list.sort((a, b) => a.version - b.version);
    for (const m of v?.markers ?? []) if (m.status === "draft" || m.status === "open" || m.status === "not_yet") open.set(m.item_id, (open.get(m.item_id) ?? 0) + 1);
    index = { versions, open, r2: r2Usage(v?.versions) };
  }
  // a write by Christoph, then a fresh load (the realtime echo of it is skipped). part: "markers" | "runs" reloads only
  // that part (egress 19.12.2026: a whole load is about 4 MB, the markers about 80 KB)
  async function wrote(fn, part = null) {
    ownWriteAt = Date.now();
    await fn();
    ownWriteAt = Date.now();
    await (part ? loadPart(part) : load(true));
  }
  // only the markers or only the runs/questions; falls back to a whole load (also when the page has no data yet)
  async function loadPart(part) {
    if (!st().value || st().loading) return load(true);
    try {
      if (part === "markers") {
        const markers = await data.loadMarkers();
        if (!markers) return load(true);
        st().value = { ...st().value, markers };
      } else {
        const runs = await data.loadRuns();
        st().value = { ...st().value, ...runs };
      }
      buildIndex();
    } catch { return load(true); }
    if (!document.activeElement?.closest?.(".st-form")) render();
  }
  // the opened post: its versions' whole meta (the list has only a part, see data.js lightVersion); once per load
  const metaReady = (it) => versionsOf(it).every((v) => v.metaFull !== false);
  const metaWait = new Map(), metaFailed = new Set();
  function ensureMeta(it) {
    if (!it || metaReady(it)) return Promise.resolve(true);
    if (metaWait.has(it.id)) return metaWait.get(it.id);
    const list = versionsOf(it);
    const p = data.loadMeta(it.id).then((metas) => {
      for (const v of list) { if (metas.has(v.id)) v.meta = metas.get(v.id); v.metaFull = true; }
      metaFailed.delete(it.id);
      return true;
    }).catch((err) => { metaFailed.add(it.id); toast(errorText(err)); return false; })
      .finally(() => { metaWait.delete(it.id); render(); });
    metaWait.set(it.id, p);
    return p;
  }
  const items = () => st().value?.items ?? [];
  const item = () => items().find((i) => i.id === st().itemId) ?? null;
  const versionsOf = (it) => index.versions.get(it.id) ?? [];
  const current = (it) => { const list = versionsOf(it); return list.find((v) => v.version === it.current_version) ?? list.at(-1) ?? null; };
  const markersOf = (it) => sortMarkers(markersFor(st().value?.markers ?? [], it));
  // hook tests (Christoph 14.12.2026): the reel A plays in full; a swipe up in the phone (or «Hook B ▲») shows only the
  // new start of B (its first hook_seconds, looped), then of C. One approval covers A, B and C (the Social post).
  const hooksOf = (ver) => ver?.meta?.hooks ?? [];
  const hookOf = (ver) => (st().hook != null ? hooksOf(ver)[st().hook] ?? null : null);
  const variantOf = (ver) => hookOf(ver)?.label ?? null;
  const mediaKey = (ver) => { const h = hookOf(ver); return h ? `${ver.id}#hook-${h.label}` : ver.id; };
  // markers of what is on screen: A without a variant, a hook only its own
  const onScreen = (ms, ver) => ms.filter((m) => (m.variant ?? null) === variantOf(ver));
  let pendingSeek = null, loopTimer = 0;   // a marker of another hook was tapped: jump there once its clip is loaded
  function setHook(n) {
    const it = item(), ver = it && current(it);
    const list = hooksOf(ver);
    const next = n == null || n < 0 || !list.length ? null : Math.min(n, list.length - 1);
    if (next === st().hook) return false;
    const playing = !video.paused;
    st().hook = next;
    st().form = null;
    video.pause();
    st().mediaFor = null;
    if (playing || next != null) video.dataset.autoplay = "1";
    render();
    return true;
  }
  // Christoph's turn: an idea to confirm, a draft or a version to look at
  const waiting = () => items().filter((i) => christophsTurn(i.status));
  // ideas wait for Christoph's Ok, with a day or for the pool; the pool is what he okayed without a day (from 3.1.2027:
  // Claude plans pool ideas into the weeks himself, Christoph approves only the reels, 25.12.2026)
  const ideas = () => items().filter((i) => i.status === "idea").sort((a, b) => String(a.day ?? "9999").localeCompare(String(b.day ?? "9999")));
  const pool = () => items().filter((i) => i.status === "idea_ok" && !i.day && (st().filter === "all" || i.channel === st().filter))
    .sort((a, b) => String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));

  // the marker as it sits on the current version (remapped through its scene when it was set on an older one)
  function placed(m, ver) {
    if (m.version === ver?.version || m.at == null) return { at: m.at, removed: false };
    return remap(m, ver?.scenes, ver?.duration);
  }

  // ---------- for «Heute» and the sidebar ----------
  const openRequests = () => (st().value?.requests ?? []).filter((q) => q.status === "pending");
  // the number in the menu: only what goes out today, the rest waits for the briefing (Christoph 21.12.2026)
  const badge = () => dueToday().length;
  // the posts behind each card on «Für dich», earliest first; the card opens the post itself, or a round through all of them
  const byDay = (a, b) => String(a.day ?? "9").localeCompare(String(b.day ?? "9"));
  const TURN = {
    sichten: () => waiting().filter((i) => LOOKING.includes(i.status)).sort(byDay),
    ideen: () => ideas(),
    verzug: () => items().filter((i) => i.day && christophsTurn(i.status) && inPipeline(i.channel, i.format) && isLate(i.status, i.day, today())).sort(byDay),
  };
  const turnHref = (name) => { const list = TURN[name](); return list.length === 1 ? `#studio/${list[0].id}` : `#studio/${name}`; };
  // goes out today and waits for a look (posts whose Social draft is still a placeholder)
  const dueToday = () => TURN.sichten().filter((i) => i.day === today());
  function agenda() {
    const out = [];
    const n = TURN.sichten().length;
    if (n) out.push({ key: "studio", lane: "today", tone: "info", title: `${n} ${n === 1 ? "Beitrag wartet" : "Beiträge warten"} auf Sichtung`, sub: "Digital Studio", where: "Studio", href: turnHref("sichten") });
    const k = ideas().length;
    if (k) out.push({ key: "studio-ideas", lane: "today", tone: "info", title: `${k} ${k === 1 ? "Idee wartet" : "Ideen warten"} auf dein Ok`, sub: "Ablauf, Schritt 1", where: "Studio", href: turnHref("ideen") });
    const lateItems = TURN.verzug(), late = lateItems.length;
    if (late) out.push({ key: "studio-late", lane: "now", tone: "alert", title: `${late} ${late === 1 ? "Beitrag ist" : "Beiträge sind"} im Ablauf im Verzug und ${late === 1 ? "wartet" : "warten"} auf dich`, sub: late === 1 ? lateItems[0].title : "Digital Studio", where: "Studio", href: turnHref("verzug") });
    const q = openRequests().length;
    if (q) out.push({ key: "studio-requests", lane: "today", tone: "info", title: `${q} ${q === 1 ? "Frage" : "Fragen"} von Claude ${q === 1 ? "wartet" : "warten"} auf dich`, sub: "zum Beispiel Vertonen mit ElevenLabs", where: "Studio", href: "#studio/fragen" });
    // R2 has no spending cap: flag it from 80 % of the free 10 GB, and loudly once it costs something
    const r2 = index.r2;
    const flag = r2Flag(r2.bytes);
    if (flag) out.push(flag.level === "cost"
      ? { key: "studio-r2", urgent: true, lane: "now", tone: "alert", title: `Cloudflare R2 kostet jetzt etwa ${flag.usd.toFixed(2)} pro Monat`, sub: `${fmtGB(r2.bytes)} gespeichert, gratis sind ${fmtGB(R2_FREE_BYTES)}. Alte Fassungen löschen?`, where: "Studio", href: "#studio" }
      : { key: "studio-r2", lane: "today", tone: "info", title: `Cloudflare R2 fast voll: ${fmtGB(r2.bytes)} von ${fmtGB(R2_FREE_BYTES)} gratis`, sub: "Darüber kostet es etwas. Alte Fassungen löschen?", where: "Studio", href: "#studio" });
    return out;
  }

  // ---------- Content-Panel (Christoph 25.12.2026, «ja mach 1 und 3»): Fliessband and Prognose ----------
  const STATION_WORD = { ok: "fertig", now: "dran", warn: "Nacharbeit", bad: "im Verzug", wait: "kommt noch" };
  function flowHtml() {
    if (!st().value) return "";
    const f = st().filter;
    const channels = FLOW_CHANNELS.filter((c) => f === "all" || c === f);
    if (!channels.length) return "";
    const t = today();
    const fb = fliessband(items(), t, { channels });
    const dot = (s, n) => `<span class="pf-dot pf-${s}" title="${esc(STATIONS[n])}: ${esc(STATION_WORD[s])}" aria-label="${esc(STATIONS[n])}: ${esc(STATION_WORD[s])}"></span>`;
    const row = ({ item: i, stations, label }) => {
      const time = postTime(i.social_post_id);
      const when = `${WEEK_DAYS[(new Date(`${i.day}T12:00:00Z`).getUTCDay() + 6) % 7]} ${dm(i.day)}${time ? ` ${HM.format(new Date(time))}` : ""}`;
      const ch = channels.length > 1 ? `${(CHANNEL_HEAD[i.channel]?.name ?? i.channel)} · ` : "";
      return `<button class="pf-row" data-action="st-open" data-id="${esc(i.id)}"><span class="pf-name"><b>${esc(i.title || "(ohne Titel)")}</b><small>${esc(ch)}${esc(when)} · ${esc(label)}</small></span>${stations.map(dot).join("")}</button>`;
    };
    return `<section class="card pf-block"><div class="blk-head"><b>Fliessband: die nächsten ${FLOW_DAYS} Tage</b></div>
      <div class="pf-sum"><div><small>Läuft</small><b>${fb.running}</b></div><div><small>Hängt</small><b class="${fb.late ? "pf-red" : ""}">${fb.late}</b></div><div><small>Bereit</small><b class="pf-green">${fb.ready}</b></div></div>
      ${fb.rows.length ? `<div class="pf-head"><span>Beitrag</span>${STATIONS.map((s) => `<span>${esc(s === "Prüfung" ? "Prüf." : s)}</span>`).join("")}</div>${fb.rows.map(row).join("")}`
        : `<p class="muted small">Alles in den nächsten ${FLOW_DAYS} Tagen ist freigegeben.</p>`}
      ${fb.more ? `<p class="muted small">und ${fb.more} weitere</p>` : ""}
      <p class="pf-legend small"><span class="pf-dot pf-ok"></span> fertig <span class="pf-dot pf-now"></span> dran <span class="pf-dot pf-warn"></span> Nacharbeit <span class="pf-dot pf-bad"></span> im Verzug</p></section>`;
  }
  function prognoseHtml() {
    if (!st().value) return "";
    const f = st().filter;
    if (f !== "all" && f !== "leesidelab/instagram") return "";
    const stats = st().value.panelStats ?? new Map();
    const res = prognose(prognosePoints(items(), (i) => [current(i), ...[...versionsOf(i)].reverse()].find((v) => v?.meta?.panel)?.meta, stats, today()));
    const head = `<div class="blk-head"><b>Prognose gegen Wirklichkeit</b></div><p class="muted small">Leeside Reels: Panel-Note gegen den Anteil, der nach 3 s noch schaut (Zahlen 7 Tage nach dem Senden).</p>`;
    if (!res.n) return `<section class="card pf-block">${head}<p class="muted small">Noch kein Reel mit Panel-Note und Zahlen nach 7 Tagen. Die ersten Punkte kommen etwa ab 8.1.</p></section>`;
    const W = 340, H = 240, L = 36, R = 10, T = 14, B = 34;
    const xs = res.points.map((p) => p.note), ys = res.points.map((p) => p.hold);
    const x0 = Math.floor(Math.min(...xs) - 0.3), x1 = Math.ceil(Math.max(...xs) + 0.3);
    const y0 = Math.max(0, Math.floor((Math.min(...ys) - 5) / 10) * 10), y1 = Math.min(100, Math.ceil((Math.max(...ys) + 5) / 10) * 10);
    const X = (v) => L + ((v - x0) / (x1 - x0 || 1)) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0 || 1)) * (H - T - B);
    const yt = []; for (let v = y0; v <= y1; v += y1 - y0 > 40 ? 20 : 10) yt.push(v);
    const xt = []; for (let v = x0; v <= x1; v++) xt.push(v);
    const grid = yt.map((v) => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="pf-grid"/><text x="${L - 6}" y="${Y(v) + 3.5}" text-anchor="end">${v} %</text>`).join("");
    const xlab = xt.map((v) => `<text x="${X(v)}" y="${H - B + 15}" text-anchor="middle">${v}</text>`).join("");
    const line = res.line ? `<line x1="${X(x0)}" y1="${Y(res.line.a + res.line.b * x0)}" x2="${X(x1)}" y2="${Y(res.line.a + res.line.b * x1)}" class="pf-fit"/>` : "";
    const dots = res.points.map((p) => `<circle cx="${X(p.note)}" cy="${Y(p.hold)}" r="${p.outlier ? 6 : 5}" class="pf-pt${p.outlier ? " pf-out" : ""}" data-action="st-open" data-id="${esc(p.id)}"><title>${esc(`${p.title}\n${dm(p.day)} · Note ${String(p.note).replace(".", ",")} · ${String(p.hold).replace(".", ",")} % nach 3 s`)}</title></circle>`).join("");
    const outs = res.points.filter((p) => p.outlier);
    const svg = `<svg class="pf-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Panel-Note gegen Anteil nach 3 s">${grid}<line x1="${L}" x2="${W - R}" y1="${H - B}" y2="${H - B}" class="pf-axis"/>${xlab}<text x="${(L + W - R) / 2}" y="${H - 4}" text-anchor="middle">Panel-Note</text>${line}${dots}</svg>`;
    const rho = res.rho == null ? "" : String(res.rho.toFixed(2)).replace(".", ",");
    const verdict = res.rho == null ? `Ab ${MIN_POINTS} Reels rechnet das Cockpit den Zusammenhang.` : res.rho >= 0.5 ? "Das Panel sagt gut voraus." : res.rho >= 0.2 ? "Das Panel sagt nur schwach voraus. Nacheichen." : "Das Panel sagt nichts voraus. Regeln prüfen.";
    return `<section class="card pf-block">${head}
      <div class="pf-sum"><div><small>Zusammenhang</small><b>${rho || "–"}</b></div><div><small>Reels</small><b>${res.n}</b></div><div><small>Ausreisser</small><b>${outs.length}</b></div></div>
      ${svg}<p class="small">${esc(verdict)}</p>
      ${outs.length ? `<ul class="pf-outs">${outs.map((p) => `<li><button class="link" data-action="st-open" data-id="${esc(p.id)}">${esc(p.title)}</button> <span class="muted small">${p.outlier === "over" ? "lief besser als benotet" : "lief schlechter als benotet"} (Note ${String(p.note).replace(".", ",")}, ${String(p.hold).replace(".", ",")} %)</span></li>`).join("")}</ul>` : ""}</section>`;
  }

  // ---------- Ablauf: 4-week block ----------
  function pipelineHtml(monday = st().blockStart ?? mondayOf(today())) {
    if (!st().value) return "";
    const t = today();
    // a channel chosen above: only its 4 weeks (Christoph 28.10.2026)
    const f = st().filter;
    const rows = pipelineBlock(items(), monday, t, 4, BLOCK_ROWS.filter((p) => f === "all" || p.channel === f), (i) => postTime(i.social_post_id));
    const hmOf = (i) => { const time = postTime(i.social_post_id); return time ? HM.format(new Date(time)) : null; };
    // every post has its own field and opens itself; an empty field opens the day
    const entry = (d) => ({ item: i, phase: p, late, hm }) => {
      const time = hmOf(i);
      const tip = `${dm(d.date)}${time ? ` ${time}` : ""} · ${isTestReel(i) ? "Test-Reel" : FORMAT_NAME[i.format] ?? ""}\nSchritt ${p.n} ${p.name}: ${p.label}\n${i.title}${late ? "\nim Verzug" : ""}`;
      const bor = parseBorrow(i.pitch);
      const copy = !bor ? "" : bor.kind === "Aufbau"
        ? `<span class="pl-copy pl-copy-a" title="Aufbau übernommen, Vorbild 3 bis 4 Monate alt"><svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5" y="5" width="8" height="9" rx="1.5"/><path d="M3 11V3.5A1.5 1.5 0 0 1 4.5 2H10"/></svg><i>3–4M</i></span>`
        : `<span class="pl-copy pl-copy-i" title="Thema getestet, Vorbild 4 bis 8 Wochen alt"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 10.5a4.5 4.5 0 1 1 5 0V12h-5z"/><path d="M6 14h4"/></svg><i>4–8W</i></span>`;
      const tip2 = bor ? `${tip}\n${bor.kind === "Aufbau" ? "Aufbau übernommen" : "Thema getestet"} nach ${bor.handle ?? "anderem Kanal"}${bor.date ? ` vom ${bor.date}` : ""}` : tip;
      return `<button class="pl-cell pl-${cellColor(i, p)}${late ? " pl-late" : ""}" data-action="st-open" data-id="${esc(i.id)}" title="${esc(tip2)}" aria-label="${esc(tip2)}">${copy}${hm ? `<span class="pl-hm">${hm}</span>` : ""}${p.who === "christoph" ? `<span class="pl-you" title="du bist dran">du</span>` : ""}</button>`;
    };
    const cell = (d, r, channel, busy) => {
      if (d.entries.length) return `<div class="pl-stack">${d.entries.map(entry(d)).join("")}</div>`;
      const tip = `${dm(d.date)} · ${r.label}${r.time ? ` ${r.time}` : ""}: nichts geplant`;
      // opening the day would show another row's post
      if (busy) return `<span class="pl-cell pl-none" title="${esc(tip)}"></span>`;
      return `<button class="pl-cell pl-none" data-action="st-day" data-channel="${esc(channel)}" data-value="${esc(d.date)}" title="${esc(tip)}" aria-label="${esc(tip)}"></button>`;
    };
    const table = (w, channel, usual) => {
      const list = weekRows(w, channel, hmOf, usual);
      if (!list.length) return `<p class="muted small pl-empty">Nichts geplant in dieser Woche.</p>`;
      return `<div class="blk-grid"><span></span>${w.days.map((d, n) => `<span class="blk-dow${d.date === t ? " today" : ""}">${WEEK_DAYS[n]}<b>${Number(d.date.slice(8))}</b></span>`).join("")}
        ${list.map((r) => `<span class="pl-row">${esc(r.label)}${r.time ? `<small>${r.time}</small>` : ""}</span>${r.days.map((d, n) => cell(d, r, channel, w.days[n].entries.length > 0)).join("")}`).join("")}</div>`;
    };
    // this week is open, the others are one line until tapped
    const openByDefault = (weeks) => (weeks.find((w) => w.monday === mondayOf(t)) ?? weeks[0]).monday;
    const week = (w, channel, usual, first) => {
      const key = `${channel}|${w.monday}`;
      const open = st().weeksOpen?.[key] ?? w.monday === first;
      const n = weekSummary(w);
      return `<button class="pl-week" data-action="st-fold" data-id="${esc(key)}" data-value="${open ? "0" : "1"}" aria-expanded="${open}"><b>${esc(dm(w.monday))} bis ${esc(dm(addDaysIso(w.monday, 6)))}</b>
        <span>${n.total ? `${n.ready} von ${n.total} bereit` : "nichts geplant"}${n.late ? ` · <em>${n.late} im Verzug</em>` : ""}</span><i aria-hidden="true">›</i></button>${open ? table(w, channel, usual) : ""}`;
    };
    const chanHead = (r) => {
      const h = CHANNEL_HEAD[r.channel] ?? { name: CHANNEL_NAME[r.channel] ?? r.channel, platform: "" };
      const c = st().value.channels?.[r.channel];
      const sub = [c?.handle ? `@${c.handle}` : "", h.platform, r.label && r.label !== h.platform ? r.label.replace(/^Zeitkacheln: /, "") : ""].filter(Boolean).join(" · ");
      return `<div class="pl-chan-head">${h.logo ? `<img class="pl-chan-logo" src="${esc(h.logo)}" alt="" width="36" height="36">` : ""}
        <div class="pl-chan-name"><b>${esc(h.name)}</b><small>${esc(sub)}</small></div>
        ${c?.followers != null ? `<div class="pl-chan-fol"><b>${c.followers.toLocaleString("de-CH")}</b><small>Follower</small></div>` : ""}</div>`;
    };
    const legend = STEPS.filter(Boolean).map((s) => `<span class="pl-key pl-${s.color}"></span> ${s.n < 5 ? `${s.n} ` : ""}${esc(s.name)}`).join(" ") + ` <span class="pl-key pl-trial"></span> Test-Reel bereit <span class="pl-key pl-story"></span> Story bereit`;
    return `<section class="card pl-block"><div class="blk-head"><b>Ablauf: Idee → Entwurf → Video → Feinschliff</b>
        <button class="btn ghost" data-action="st-block" data-value="-28" aria-label="4 Wochen zurück">‹</button><span>4 Wochen ab ${esc(dm(monday))}</span><button class="btn ghost" data-action="st-block" data-value="28" aria-label="4 Wochen vor">›</button></div>
      ${rows.map((r) => { const usual = usualTimes(r.weeks, hmOf), first = openByDefault(r.weeks); return `<div class="pl-chan">${chanHead(r)}${r.weeks.map((w) => week(w, r.channel, usual, first)).join("")}</div>`; }).join("")}
      <p class="muted small blk-legend">${legend} · <span class="pl-key pl-late-key"></span> im Verzug · «du» = du bist dran · Uhrzeit im Feld = weicht von der Zeile ab</p>
      <p class="muted small">Fristen vor dem Sendetag: Idee ${DEADLINE_DAYS[1]} Tage, Entwurf ${DEADLINE_DAYS[2]}, Video ${DEADLINE_DAYS[3]}, Feinschliff ${DEADLINE_DAYS[4]}.</p></section>`;
  }

  // ---------- Claude in the background (gaming PC, scripts/studio-worker.mjs) ----------
  const WHEN = new Intl.DateTimeFormat("de-CH", { timeZone: "Europe/Zurich", weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  const when = (iso) => (iso ? WHEN.format(new Date(iso)) : "");
  function requestHtml(q) {
    const cost = [q.sentences != null ? `${q.sentences} Sätze` : "", q.credits != null ? `etwa ${q.credits.toLocaleString("de-CH")} Credits` : ""].filter(Boolean).join(", ");
    return `<div class="st-req">
      <div><b>${esc(q.title)}</b>${cost ? `<span class="muted small"> · ${esc(cost)}</span>` : ""}
        ${q.body ? `<details><summary class="small">Text ansehen</summary><p class="st-pkg-text small">${esc(q.body)}</p></details>` : ""}</div>
      ${q.status === "pending"
        ? `<div class="st-idea-act"><button class="btn ghost" data-action="st-req" data-id="${esc(q.id)}" data-value="declined">Nein</button><button class="btn" data-action="st-req" data-id="${esc(q.id)}" data-value="approved">✓ ${q.kind === "voice" ? "Vertonen ok" : "Ok"}</button></div>`
        : `<span class="pill st-approved">ok, Claude ist dran</span>`}</div>`;
  }
  // questions from the chats; the daily background run and its button are switched off since 20.12.2026 (scripts/studio-worker.mjs)
  function requestsHtml() {
    const reqs = st().value.requests ?? [];
    return reqs.length ? `<section class="card st-runs"><h3>Fragen von Claude</h3>${reqs.map(requestHtml).join("")}</section>` : "";
  }

  function ideasHtml() {
    const list = ideas();
    if (!list.length) return "";
    return `<section class="card st-ideas"><h3>Ideen (${list.length}): dein Ok</h3>${list.map((i) => `<div class="st-idea">
        <div><span class="muted small">${esc(CHANNEL_NAME[i.channel] ?? i.channel)} · ${esc(FORMAT_NAME[i.format] ?? i.format)} · ${i.day ? `${esc(dm(i.day))} · Ok bis ${esc(dm(deadline(i.day, 1)))}` : "für den Ideenpool"}</span>
          <b>${esc(i.title)}</b>${i.pitch ? `<p class="st-pkg-text">${esc(i.pitch)}</p>` : ""}</div>
        <div class="st-idea-act"><button class="btn" data-action="st-idea-ok" data-id="${esc(i.id)}">Idee ok</button>
          <button class="btn ghost" data-action="st-idea-drop" data-id="${esc(i.id)}">Andere Idee …</button></div></div>`).join("")}</section>`;
  }
  // the idea pool (read only): on Sunday Claude proposes the week after next from it, Christoph says Ok in «Ideen: dein Ok»
  function poolHtml() {
    const list = pool();
    return `<section class="card st-ideas"><h3>Ideenpool (${list.length})</h3>
      <p class="muted small">Ideen mit deinem Ok, noch ohne Tag. Claude plant sie selbst in die Wochen ein, du gibst danach nur noch die Reels frei.</p>
      ${list.length ? list.map((i) => `<div class="st-idea"><div><span class="muted small">${esc(CHANNEL_NAME[i.channel] ?? i.channel)} · ${esc(FORMAT_NAME[i.format] ?? i.format)}</span>
        <b>${esc(i.title)}</b>${i.pitch ? `<p class="st-pkg-text">${esc(i.pitch)}</p>` : ""}</div>
        <div class="st-idea-act"><button class="btn ghost" data-action="st-idea-drop" data-id="${esc(i.id)}">Streichen …</button></div></div>`).join("") : `<p class="muted small">Noch leer. Neue Ideen erscheinen oben unter «Ideen: dein Ok».</p>`}</section>`;
  }
  const itemForPost = (postId) => items().find((i) => i.social_post_id === postId) ?? null;
  // pictures instead of a video: carousels, single pictures and stories made of photos (source.pages)
  const pagesOf = (it) => isPages(it.format) || !!current(it)?.source?.pages;

  // ---------- media ----------
  async function ensureMedia(it) {
    const ver = current(it);
    if (!ver) return;
    const key = mediaKey(ver);
    if (st().mediaFor === key) return;
    st().mediaFor = key;
    // thumbnails of a long video: R2 keys or Social bucket paths
    const thumbs = ver.meta?.thumbnails ?? [];
    const turls = await Promise.all(thumbs.map((t) => data.mediaUrl(t?.key ? { kind: "r2", key: t.key } : t?.path ? { kind: "storage", path: t.path } : null)));
    if (st().mediaFor !== key) return;   // another post was opened meanwhile
    turls.forEach((u, i) => { st().urls[`${ver.id}#t${i}`] = u; });
    if (pagesOf(it)) { if (turls.length) render(); return; }
    // a hook clip comes from the Social bucket (the browser loads only the first seconds it plays)
    const hook = hookOf(ver);
    const url = st().local[key] ?? await data.mediaUrl(hook ? { kind: "storage", path: hook.path } : ver.source);
    if (st().mediaFor !== key) return;
    st().urls[key] = url;
    if (url && video.src !== url) { rate = 1; video.src = url; video.load(); }
    if (!url) video.removeAttribute("src");
    if (url && video.dataset.autoplay) { delete video.dataset.autoplay; video.play().catch(() => {}); }
    render();
  }
  // a hook loops its new start; A shows the way to the hooks when it ends
  video.addEventListener("loadedmetadata", () => { if (pendingSeek != null) { video.currentTime = pendingSeek; pendingSeek = null; } });
  video.addEventListener("ended", () => { const it = item(), ver = it && current(it); if (hookOf(ver)) { video.currentTime = 0; video.play().catch(() => {}); } });
  // a tap on the iPhone or laptop: the video alone in full screen with the browser's own controls (Christoph 29.10.2026);
  // the iPhone has no element full screen, only its video player (webkitEnterFullscreen)
  function full() {
    const it = item();
    if (!it) return;
    // the whole frame, so swiping and the dots work in full screen too; the iPhone has no full screen for pictures,
    // so there the frame fills the window instead (st().lightbox), closed by a tap, × or Esc
    if (pagesOf(it)) {
      const fr = document.querySelector(".st-frame.pages");
      if (!st().lightbox && fr?.requestFullscreen && document.fullscreenEnabled) fr.requestFullscreen().catch(() => lightbox(true));
      else lightbox(!st().lightbox);
      return;
    }
    if (!video.currentSrc) return;
    video.controls = true;
    if (video.requestFullscreen) video.requestFullscreen().catch(() => { video.controls = false; });
    else if (video.webkitEnterFullscreen) video.webkitEnterFullscreen();
    else { video.controls = false; return; }
    if (video.paused) video.play().catch(() => {});
  }
  function lightbox(on) { st().lightbox = on; render(); }
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) { video.controls = false; tick(); } });
  video.addEventListener("webkitendfullscreen", () => { video.controls = false; tick(); });

  function pickLocal(ver) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "video/mp4,video/quicktime,video/*";
    input.addEventListener("change", () => {
      const f = input.files?.[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      const key = mediaKey(ver);
      if (st().local[key]) URL.revokeObjectURL(st().local[key]);
      st().local[key] = url;
      st().urls[key] = url;
      st().mediaFor = key;
      rate = 1;
      video.src = url;
      video.load();
      render();
    }, { once: true });
    input.click();
  }

  // ---------- views ----------
  function view() {
    const s = st();
    if (s.value === null) return `<section class="card"><h2>Digital Studio einrichten</h2><p class="note">Einmal im Supabase SQL-Editor <code>supabase/migrations/20261028100000_studio.sql</code> ausführen und die Funktion <code>studio-media</code> hochladen (Anleitung <code>docs/studio-setup.md</code>).</p></section>`;
    if (!s.value) return s.error ? `<p class="error">${esc(errorText(s.error))}</p>` : `<p class="muted loading">Lädt …</p>`;
    const it = item();
    if (it) return itemView(it);
    return overview();
  }

  // the post inside a point of the briefing (Christoph 21.12.2026: watch and approve there, no switching): the same
  // player, markers and approval as on the studio page, without its navigation. null = not in the studio
  function embed(ref, onDone) {
    const s = st();
    if (!s.value) return s.error ? `<p class="error">${esc(errorText(s.error))}</p>` : `<p class="muted loading">Lädt …</p>`;
    const it = items().find((i) => i.slug === ref || i.id === ref);
    if (!it) return null;
    setItemFromRoute(it.id);
    s.onDone = onDone;
    if (!metaReady(it)) {
      if (!metaFailed.has(it.id)) queueMicrotask(() => ensureMeta(it));
      return `<p class="muted loading">${metaFailed.has(it.id) ? "Die Fassung liess sich nicht laden. Seite neu laden." : "Lädt die Fassung …"}</p>`;
    }
    queueMicrotask(() => ensureMedia(it));
    const ver = current(it), ms = markersOf(it);
    return `<div class="st-embed">${it.status === "idea" ? `<p class="st-pkg-text">${esc(it.pitch ?? "")}</p>` : ""}
      ${ver && it.status !== "idea" ? `<div class="st-stage">${pagesOf(it) ? pagesView(it, ver, ms) : playerView(it, ver, ms)}</div>${s.form ? formView(it) : ""}${ms.length ? markerList(it, ver, ms) : ""}
      <details class="br-more" data-ag-key="br-package"${S.agOpen.has("br-package") ? " open" : ""}><summary>Text, Titel und Hinweise</summary>${packageView(it, ver)}</details>` : ""}
      ${topAction(it, ms)}</div>`;
  }
  const refStatus = (ref) => items().find((i) => i.slug === ref || i.id === ref)?.status ?? null;
  // a comment written in the briefing: a marker for the whole post, then back to Claude
  async function feedback(text) {
    const it = item(), ver = it && current(it);
    if (!ver) throw new Error("Zu diesem Beitrag gibt es noch keine Fassung.");
    video.pause();
    await wrote(async () => {
      await data.saveMarker({ item_id: it.id, version: ver.version, target: "general", category: "text", body: text, x: null, y: null, at: null, page: null, scene_id: null, offset_s: null });
      await data.finishReview(it);
    });
  }

  // Social «Strategie & Intelligence» (Christoph 25.12.2026, «umbauen»): the studio is only for looking and approving;
  // ideas, Fliessband and Ablauf are the «Planung» there, the Prognose its own view. Same data and actions (st-…).
  function channelChips() {
    const s = st();
    const channels = [...new Set([...WEEKPLAN.map((c) => `${c.app_id}/${c.platform}`), ...items().map((i) => i.channel)])];
    return [["all", "Alle Kanäle"], ...channels.map((c) => [c, CHANNEL_NAME[c] ?? c])]
      .map(([v, l]) => `<button class="chip${s.filter === v ? " on" : ""}" data-action="st-filter" data-value="${esc(v)}">${esc(l)}</button>`).join("");
  }
  const notReady = () => (st().value === null ? `<p class="note">Das Digital Studio ist noch nicht eingerichtet (docs/studio-setup.md).</p>` : !st().value ? (st().error ? `<p class="error">${esc(errorText(st().error))}</p>` : `<p class="muted loading">Lädt …</p>`) : "");
  // Leeside standard week from 11.1.2027 (Christoph 25.12.2026: «eine standardwoche im cockpit unter planung»).
  // Claude fills it from the pool every Sunday; source of truth: 03_Social/Sendeplan.md and leesidelab/docs/ideenpool.md
  const STANDARD_WEEK = [
    ["Mo", "Faustregel", "", "Remake eines Treffers"],
    ["Di", "Faustregel", "Test: eigener Treffer, neuer Einstieg", "Unfall"],
    ["Mi", "Faustregel", "Test: Aufbau der Konkurrenz", "Wissen oder Technik"],
    ["Do", "Faustregel", "", "Wissen oder Technik"],
    ["Fr", "Faustregel", "Test: neuer Einstieg aus dem Pool", "Unfall"],
    ["Sa", "Faustregel", "", "Wissen oder Technik"],
    ["So", "Faustregel", "", "Thema der Konkurrenz"],
  ];
  function standardWeekHtml() {
    const cell = (t) => (t ? `<td>${esc(t)}</td>` : `<td class="muted">·</td>`);
    return `<section class="card st-ideas"><h3>Standardwoche Leeside (ab 11.1.)</h3>
      <p class="muted small">Claude füllt sie jeden Sonntag aus dem Ideenpool. Jedes Reel hat etwas zum Speichern. Story jeden Tag um 20:30. Test-Reels nur an Nicht-Follower.</p>
      <div class="st-stdweek-wrap"><table class="st-stdweek"><thead><tr><th></th><th>13:00</th><th>15:30</th><th>18:00</th></tr></thead>
      <tbody>${STANDARD_WEEK.map(([d, a, b, c]) => `<tr><th>${d}</th>${cell(a)}${cell(b)}${cell(c)}</tr>`).join("")}</tbody></table></div>
      <p class="muted small">Pro Woche: 14 Reels (7 Faustregeln, 3 Wissen, 2 Unfälle, 1 Remake, 1 Konkurrenz-Thema) und 3 Test-Reels.</p></section>`;
  }
  function planView() {
    const s = st();
    if (!s.value) return notReady();
    return `<div class="toolbar"><div class="chips">${channelChips()}</div></div>
      ${s.filter === "all" || s.filter === "leesidelab/instagram" ? standardWeekHtml() : ""}${s.filter === "all" || PIPELINE_CHANNELS.includes(s.filter) ? ideasHtml() + poolHtml() : ""}${flowHtml()}`;
  }
  const prognoseView = () => (st().value ? prognoseHtml() || `<p class="muted">Die Prognose gibt es für Leeside Instagram.</p>` : notReady());

  // «Sichten» (Christoph 25.12.2026): the Ablauf block, then what waits for his look at the very bottom; the full week lists are gone
  // («das schaue ich nie an»), the Ablauf moved here from Strategie → Planung («die freigabe hier bitte ins studio»)
  function overview() {
    const s = st();
    const channels = [...new Set([...WEEKPLAN.map((c) => `${c.app_id}/${c.platform}`), ...items().map((i) => i.channel)])];
    const shown = channels.filter((c) => s.filter === "all" || c === s.filter);
    const toSee = roundOrder(items().filter((i) => LOOKING.includes(i.status) && shown.includes(i.channel)));
    return `<div class="toolbar"><div class="chips">${channelChips()}</div></div>
      ${(() => { const r2 = index.r2; const fl = r2Flag(r2.bytes); return r2.files ? `<p class="small ${fl?.level === "cost" ? "error" : fl ? "warn-text" : "muted"}">Cloudflare R2: ${fmtGB(r2.bytes)} von ${fmtGB(R2_FREE_BYTES)} gratis (${r2.files} Dateien)${fl?.level === "cost" ? `, kostet etwa ${fl.usd.toFixed(2)} pro Monat` : ""}.</p>` : ""; })()}
      ${requestsHtml()}
      ${s.filter === "all" || BLOCK_ROWS.some((r) => r.channel === s.filter) ? pipelineHtml() : ""}
      <section class="card st-week"><div class="st-week-head"><b>Zu sichten</b>
          ${toSee.length ? `<button class="btn" data-action="st-round" data-value="all">Alle ansehen (${toSee.length})</button>` : `<span class="muted small">nichts zu sichten</span>`}</div>
        ${toSee.length ? `<div class="st-cards">${toSee.map(card).join("")}</div>` : ""}</section>`;
  }

  function card(it) {
    const n = index.open.get(it.id) ?? 0;
    const pl = inPipeline(it.channel, it.format) ? phaseOf(it.status) : null;
    return `<button class="st-card st-${it.status}${pl ? ` pl-card-${pl.color}${it.day && isLate(it.status, it.day, today()) ? " pl-late" : ""}` : ""}" data-action="st-open" data-id="${esc(it.id)}">
      <span class="st-card-top"><span class="muted small">${it.day ? WEEK_DAYS[(new Date(`${it.day}T12:00:00Z`).getUTCDay() + 6) % 7] : ""} ${esc(dm(it.day))} · ${esc(FORMAT_NAME[it.format] ?? it.format)}</span>${n ? `<span class="count-chip calm">${n}</span>` : ""}</span>
      <b>${esc(it.title || "(ohne Titel)")}</b><span class="st-state">${pl ? `Schritt ${pl.n} · ` : ""}${esc(STATUS[it.status])}${it.current_version > 1 ? ` · Fassung ${it.current_version}` : ""}</span></button>`;
  }

  // copy reels: link to the original on every step (Christoph 22.12.2026)
  function borrowLink(it) {
    const bor = parseBorrow(it.pitch);
    if (!bor?.url || !/^https:\/\/(www\.)?instagram\.com\//.test(bor.url)) return "";
    return `<p class="st-note st-borrow"><b>${bor.kind === "Aufbau" ? "Aufbau übernommen von" : "Thema getestet nach"}:</b> <a href="${esc(bor.url)}" target="_blank" rel="noopener">${esc(bor.title || "Original-Reel")}</a> (${esc(bor.handle ?? "")}${bor.date ? `, ${esc(bor.date)}` : ""})</p>`;
  }

  // step 1: the idea as Claude proposed it
  function ideaView(it) {
    const done = it.status !== "idea";
    return `<section class="card st-ideas"><h3>Idee</h3><p class="st-pkg-text">${esc(it.pitch || "(keine Beschreibung)")}</p>
      ${it.idea_note ? `<p class="st-note"><b>Deine Notiz:</b> ${esc(it.idea_note)}</p>` : ""}
      ${done ? `<p class="muted small">${esc(STATUS[it.status])}</p>` : `<div class="st-idea-act"><button class="btn" data-action="st-idea-ok" data-id="${esc(it.id)}">Idee ok</button>
        <button class="btn ghost" data-action="st-idea-drop" data-id="${esc(it.id)}">Andere Idee …</button></div>
        <p class="muted small">${it.day ? `Bei «Idee ok» macht Claude einen einfachen Entwurf mit Gratis-Stimme. Ok bis ${esc(dm(deadline(it.day, 1)))}.` : "Bei «Idee ok» kommt die Idee in den Pool, Claude plant sie selbst ein."}</p>`}</section>`;
  }

  function itemView(it) {
    const s = st();
    const ver = current(it);
    if (!metaReady(it)) {
      if (!metaFailed.has(it.id)) queueMicrotask(() => ensureMeta(it));
      return `<div class="st-head"><button class="link" data-action="st-close">‹ Übersicht</button></div>
      <p class="${metaFailed.has(it.id) ? "error" : "muted loading"}">${metaFailed.has(it.id) ? "Die Fassung liess sich nicht laden. Seite neu laden." : "Lädt die Fassung …"}</p>`;
    }
    queueMicrotask(() => ensureMedia(it));
    const ms = markersOf(it);
    const r = s.round;
    const nav = r ? `<span class="muted small">${r.name ?? "Wochenrunde"} ${r.idx + 1} von ${r.ids.length}</span>
        <button class="btn ghost" data-action="st-round-step" data-value="-1"${r.idx ? "" : " disabled"}>‹ Zurück</button>
        <button class="btn ghost" data-action="st-round-step" data-value="1"${r.idx < r.ids.length - 1 ? "" : " disabled"}>Weiter ›</button>` : "";
    return `<div class="st-head"><button class="link" data-action="st-close">‹ Übersicht</button>${nav}${topAction(it, ms)}</div>
      <div class="st-title"><span class="muted small">${esc(CHANNEL_NAME[it.channel] ?? it.channel)} · ${esc(FORMAT_NAME[it.format] ?? it.format)} · ${esc(dm(it.day))}${ver ? ` · Fassung ${it.current_version}` : ""}</span>
        <h2>${esc(it.title || "(ohne Titel)")}</h2>
        <span class="pill st-now st-${it.status}">${esc(STATUS[it.status])}</span>${borrowLink(it)}</div>
      ${it.status !== "dropped" ? stepper(it) : ""}
      ${claudeNote(it)}
      ${(st().value?.requests ?? []).filter((q) => q.item_id === it.id).map(requestHtml).join("")}
      ${it.pitch || it.status === "idea" ? ideaView(it) : ""}
      ${["idea", "idea_ok", "dropped"].includes(it.status) && !ver ? "" : `<div class="st-body${it.format === "video_long" ? " wide" : ""}">
        <div class="st-stage">${ver ? (pagesOf(it) ? pagesView(it, ver, ms) : playerView(it, ver, ms)) : `<p class="note">Noch keine Fassung. Sie kommt mit dem Import oder mit <code>npm run studio -- upload</code>.</p>`}</div>
        <aside class="st-side">${formView(it)}${markerList(it, ver, ms)}${actions(it, ms)}</aside>
      </div>`}
      ${ver ? packageView(it, ver) : ""}`;
  }

  // the one button that moves the post on, always at the top (also without any marker: «approve as it is»)
  // the buttons that move the post on, always at the top; each says what happens next (Christoph 28.10.2026)
  function topAction(it, ms) {
    const drafts = ms.filter((m) => m.status === "draft").length;
    const notYet = ms.filter((m) => m.status === "not_yet").length;
    const n = drafts + notYet;
    const pts = (k) => `${k} ${k === 1 ? "Punkt" : "Punkte"}`;
    const btn = (action, label, ghost = false, id = "") => `<button class="btn${ghost ? " ghost" : ""}" data-action="${action}"${id ? ` data-id="${esc(id)}"` : ""}>${label}</button>`;
    const wrap = (html) => `<div class="st-top">${html}</div>`;
    const full = inPipeline(it.channel, it.format);
    switch (it.status) {
      case "idea": return wrap(btn("st-idea-drop", "Andere Idee …", true, it.id) + btn("st-idea-ok", "✓ Idee ok: Entwurf machen", false, it.id));
      case "draft": return wrap(drafts
        ? btn("st-finish", `${pts(drafts)} an Claude: Video machen`)
        : btn("st-finish", "✓ Entwurf passt: Video machen"));
      case "review1": return wrap(n
        ? btn("st-approve", "Trotzdem freigeben", true) + btn("st-finish", `${pts(n)} an Claude: Feinschliff`)
        : btn("st-approve", full ? "✓ Passt so: freigeben (ohne Feinschliff)" : "✓ Passt so: freigeben"));
      case "review2": return wrap(n
        ? btn("st-again", `${pts(n)} nochmals an Claude`)
        : btn("st-approve", "✓ Freigeben: geht raus"));
      case "approved": return wrap(`<span class="pill st-approved">✓ freigegeben${it.day ? `, ${it.day < today() ? "ging" : "geht"} am ${esc(dm(it.day))} raus` : ""}</span>`
        + (!it.day || it.day >= today() ? btn("st-withdraw", "Freigabe zurückziehen", true) : ""));
      case "idea_ok": case "draft_done": case "work": return wrap(`<span class="muted small">Claude ist dran</span>`);
      default: return "";
    }
  }

// which Claude chat does the work for a channel (table «Zuständiger Chat» in C:QNHCLAUDE.md)
  const CHAT = { "leesidelab/instagram": "Leesidelab Instagram channel", "leesidelab/youtube": "Zeitkacheln 1", "downwind/instagram": "Downwind Social", "wolkenhof/youtube": "Wolkenhof 2" };
  const WHAT = { idea_ok: "den Entwurf", draft_done: "das Video", work: "den Feinschliff" };
  // when Claude is on: what, by when (deadline of the step) and which chat; the chats look at the studio at every start
  function claudeNote(it) {
    const what = WHAT[it.status];
    if (!what) return "";
    const by = it.day ? deadline(it.day, phaseOf(it.status).n) : null;
    const late = it.day && isLate(it.status, it.day, today());
    return `<p class="note small st-claude${late ? " late" : ""}">Claude macht ${what}${by ? ` bis ${esc(dm(by))}` : ""}${late ? " (im Verzug)." : by ? "" : "."} Zuständig: Chat «${esc(CHAT[it.channel] ?? "Set QNH GmbH")}». Er schaut beim nächsten Start ins Studio, die neue Fassung erscheint dann hier.</p>`;
  }

  // where the post stands: the steps of the Ablauf (or only the two looks for posts outside it), whose turn it is
  function stepper(it) {
    const full = inPipeline(it.channel, it.format);
    const steps = full
      ? [["Idee", ["idea"], []], ["Entwurf", ["draft"], ["idea_ok"]], ["Video · Sichtung 1", ["review1"], ["draft_done"]], ["Feinschliff · Sichtung 2", ["review2"], ["work"]], ["bereit", [], []]]
      : [["Sichtung 1", ["review1"], []], ["Feinschliff · Sichtung 2", ["review2"], ["work"]], ["bereit", [], []]];
    const idx = it.status === "approved" ? steps.length - 1 : steps.findIndex(([, mine, claude]) => mine.includes(it.status) || claude.includes(it.status));
    // idea_ok belongs to the draft step (Claude makes it)
    const cur = it.status === "idea_ok" ? (full ? 1 : idx) : idx;
    const late = it.day && it.status !== "approved" && isLate(it.status, it.day, today());
    return `<ol class="st-steps${late ? " late" : ""}" aria-label="Stand">${steps.map(([label, mine], i) => {
      const state = i < cur || it.status === "approved" ? "done" : i === cur ? "now" : "next";
      const who = state === "now" && it.status !== "approved" ? (mine.includes(it.status) ? "du bist dran" : "Claude ist dran") : "";
      return `<li class="st-step ${state} pl-${full ? STEPS[Math.min(i + 1, 5)].color : i === steps.length - 1 ? "green" : i ? "yellow" : "orange"}"><span class="st-dot">${state === "done" ? "✓" : i + 1}</span><span><b>${esc(label)}</b>${who ? `<small>${who}</small>` : ""}</span></li>`;
    }).join("")}</ol>${late ? `<p class="small error">Im Verzug: dieser Schritt hätte bis ${esc(dm(deadline(it.day, phaseOf(it.status).n)))} fertig sein sollen.</p>` : ""}`;
  }

  // ---------- device frames: the post as the viewer sees it (Christoph 28.10.2026) ----------
  // Instagram: a phone with the feed post (carousel, picture) or the full-screen reel/story with its overlay;
  // YouTube: a laptop with the player and the title below (Shorts: a phone). The overlays never take clicks,
  // so markers can still be set on the picture, and they show where Instagram covers the picture.
  const isPhone = (it) => it.channel.endsWith("/instagram") || it.format !== "video_long";
  const fullScreen = (it) => ["reel", "short", "story"].includes(it.format);
  function chosenTitle(ver) {
    const m = ver?.meta ?? {};
    return (m.titles ?? [])[m.chosen_title ?? 0] ?? "";
  }
  function screenOverlay(it, ver, page = 0, pageCount = 0) {
    if (!fullScreen(it)) return "";
    const handle = handleFor(it.channel);
    const text = it.channel.endsWith("/youtube") ? chosenTitle(ver) || it.title : ver?.meta?.caption ?? "";
    if (it.format === "story") return `<div class="dev-ui dev-story" aria-hidden="true"><span class="dev-bar">${pageCount > 1 ? Array.from({ length: pageCount }, (_, i) => `<i class="${i <= page ? "on" : ""}"></i>`).join("") : ""}</span><span class="dev-who"><i class="dev-av"></i>${esc(handle)}</span></div>`;
    return `<div class="dev-ui dev-reel" aria-hidden="true"><div class="dev-side"><span>♡</span><span>💬</span><span>➤</span><span>⋯</span></div>
      <div class="dev-cap"><span class="dev-who"><i class="dev-av"></i>${esc(handle)}</span><p>${esc(String(text).split("\n").find(Boolean) ?? "")}</p></div></div>`;
  }
  function device(it, ver, frame) {
    const handle = handleFor(it.channel);
    if (!isPhone(it)) {
      const desc = String(ver?.meta?.description ?? ver?.meta?.caption ?? "").split("\n").filter(Boolean).slice(0, 2).join(" ");
      return `<div class="dev-laptop" data-action="st-full" title="Vollbild"><div class="dev-lid"><div class="dev-screen dev-yt">${frame}
          <div class="yt-meta"><b>${esc(chosenTitle(ver) || it.title)}</b><span class="dev-who"><i class="dev-av"></i>${esc(handle)}</span>${desc ? `<p>${esc(desc)}</p>` : ""}</div></div></div><div class="dev-base"></div></div>`;
    }
    const status = `<div class="ios-status" aria-hidden="true"><span>9:41</span><i class="ios-island"></i><span>▮▮▮ ▭</span></div>`;
    const tabs = it.channel.endsWith("/instagram") && it.format !== "story" ? `<div class="ig-tabs" aria-hidden="true"><span>⌂</span><span>⌕</span><span>⊕</span><span>▶</span><span>◯</span></div>` : "";
    if (fullScreen(it)) return `<div class="dev-phone" data-action="st-full" title="Vollbild"><div class="dev-screen dev-full${it.format === "story" ? " dev-storyscreen" : ""}">${status}<div class="dev-content">${frame}</div>${tabs}</div></div>`;
    const cap = String(ver?.meta?.caption ?? "");
    return `<div class="dev-phone" data-action="st-full" title="Vollbild"><div class="dev-screen dev-feed">${status}<div class="dev-content">
        <div class="ig-head"><span class="dev-who"><i class="dev-av"></i>${esc(handle)}</span><span>⋯</span></div>${frame}
        <div class="ig-act"><span>♡ 💬 ➤</span><span>⌑</span></div>
        <div class="ig-cap"><b>${esc(handle)}</b> ${esc(cap.slice(0, 220))}${cap.length > 220 ? " … mehr" : ""}</div>
        ${ver?.meta?.first_comment ? `<div class="ig-com"><b>${esc(handle)}</b> ${esc(ver.meta.first_comment.slice(0, 120))}</div>` : ""}</div>${tabs}</div></div>`;
  }

  // ---------- «Speichern»: the video or the pictures onto the phone (save.js) ----------
  function saveList(it, ver, kind) {
    const s = st();
    const title = it.slug || chosenTitle(ver) || it.title;
    if (kind === "video") {
      const url = s.urls[ver.id];
      return url ? [{ url, name: fileName({ title, version: it.current_version, url, fallbackExt: "mp4" }) }] : [];
    }
    const pages = data.pageUrls(ver.source);
    const idx = kind === "page" ? [Math.min(s.page, pages.length - 1)] : pages.map((_, i) => i);
    return idx.filter((i) => pages[i]).map((i) => ({ url: pages[i], name: fileName({ title, version: it.current_version, page: pages.length > 1 ? i : null, url: pages[i], fallbackExt: "jpg" }) }));
  }
  async function saveMedia(kind) {
    const s = st();
    const it = item();
    const ver = it && current(it);
    if (!ver || s.save?.busy) return;
    const list = saveList(it, ver, kind);
    if (!list.length) { toast("Nichts zum Speichern."); return; }
    const key = `${ver.id}:${kind}:${kind === "page" ? s.page : ""}`;
    s.save = { key, busy: true, files: null, err: null };
    render();
    try {
      const files = await Promise.all(list.map((x) => fetchFile(x.url, x.name)));
      if (st().save?.key !== key) return;
      // the share sheet needs a fresh tap (Safari): the file waits for «Jetzt sichern»; laptops download right away
      if (canShareFiles(files)) st().save = { key, busy: false, files, err: null };
      else { downloadFiles(files); st().save = null; toast(files.length > 1 ? `${files.length} Dateien heruntergeladen.` : "Heruntergeladen."); }
    } catch (err) {
      if (st().save?.key === key) st().save = { key, busy: false, files: null, err: errorText(err) };
    }
    render();
  }
  function shareSaved() {
    const s = st();
    const files = s.save?.files;
    if (!files) return;
    // straight from the tap, no await before it (otherwise Safari refuses the share sheet)
    navigator.share({ files }).then(() => { st().save = null; render(); })
      .catch((err) => { if (err?.name !== "AbortError") { downloadFiles(files); st().save = null; render(); } });
  }
  function saveRow(it, ver, mode, nPages = 0) {
    const s = st();
    // only the save that belongs to this version (and, for one picture, to the page shown now)
    const sv = s.save?.key?.startsWith(`${ver.id}:`) && !(s.save.key.includes(":page:") && !s.save.key.endsWith(`:page:${s.page}`)) ? s.save : null;
    if (mode === "video") {
      const url = s.urls[ver.id];
      if (!url || ver.source?.kind === "local") return "";
      if (ver.source?.kind === "r2") {           // long video in R2: too big to hold in memory, the page may not fetch it (CSP)
        const name = fileName({ title: it.slug || chosenTitle(ver) || it.title, version: it.current_version, url, fallbackExt: "mp4" });
        return `<div class="st-save"><a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener" download="${esc(name)}">⬇ Video öffnen</a>
          <span class="muted small">Öffnet sich im Browser. Auf dem iPhone dort Teilen → «In Dateien sichern».</span></div>`;
      }
    }
    if (sv?.files) {
      return `<div class="st-save"><button class="btn" data-action="st-save-share">⬇ Jetzt sichern · ${esc(sizeText(sv.files))}</button>
        <button class="link" data-action="st-save-cancel">Abbrechen</button>
        <span class="muted small">Auf dem iPhone «${mode === "video" ? "Video" : "Bild"} sichern» wählen, dann ist es in Fotos.</span></div>`;
    }
    const dis = sv?.busy ? " disabled" : "";
    const err = sv?.err ? `<span class="error small">${esc(sv.err)}</span>` : "";
    const busy = sv?.busy ? `<span class="muted small">Lädt …</span>` : "";
    if (mode === "video") return `<div class="st-save"><button class="btn ghost" data-action="st-save" data-value="video"${dis}>⬇ Speichern</button>${busy}${err}</div>`;
    if (!nPages) return "";
    return `<div class="st-save"><button class="btn ghost" data-action="st-save" data-value="page"${dis}>⬇ ${nPages > 1 ? "Dieses Bild" : "Bild speichern"}</button>
      ${nPages > 1 ? `<button class="btn ghost" data-action="st-save" data-value="pages"${dis}>⬇ Alle ${nPages} Bilder</button>` : ""}${busy}${err}</div>`;
  }

  // the hooks in the phone: label «Hook B», the arrows up (next) and down (back to A / B)
  function hookBar(ver) {
    const list = hooksOf(ver);
    if (!list.length) return "";
    const h = st().hook;
    const next = h == null ? list[0] : list[h + 1];
    const prev = h == null ? null : h === 0 ? "A" : `Hook ${list[h - 1].label}`;
    return `${h != null ? `<span class="st-hook-label">Hook ${esc(list[h].label)}<small>nur die ersten ${esc(String(list[h].hook_seconds).replace(".", ","))} s</small></span>` : ""}
      <div class="st-hook-nav">${prev ? `<button class="st-hook-btn" data-action="st-hook" data-value="-1" title="Zurück">▼ ${esc(prev)}</button>` : ""}${next ? `<button class="st-hook-btn" data-action="st-hook" data-value="1" title="Nach oben wischen">▲ Hook ${esc(next.label)}</button>` : ""}</div>`;
  }
  function playerView(it, ver, ms) {
    const s = st();
    const hook = hookOf(ver);
    const url = s.urls[mediaKey(ver)];
    const vertical = it.format !== "video_long";
    const dur = hook ? hook.hook_seconds : ver.duration || video.duration || 0;
    ms = onScreen(ms, ver);
    const ticks = hook ? "" : (ver.scenes ?? []).map((sc) => `<span class="st-scene" style="left:${dur ? (sc.start / dur) * 100 : 0}%" title="${esc(sc.label)}"></span>`).join("");
    const mticks = ms.filter((m) => m.target === "medium").map((m) => { const p = placed(m, ver); return p.at == null ? "" : `<button class="st-mtick st-m-${m.status}" style="left:${dur ? (p.at / dur) * 100 : 0}%" data-action="st-seek" data-value="${p.at}" title="${esc(m.body)}"></button>`; }).join("");
    const spot = s.form?.x != null ? `<span class="st-spot form" style="left:${s.form.x}%;top:${s.form.y}%"></span>` : "";
    const spots = ms.filter((m) => m.target === "medium" && m.x != null).map((m) => { const p = placed(m, ver); return p.at == null ? "" : `<span class="st-spot st-m-${m.status}" data-at="${p.at}" style="left:${m.x}%;top:${m.y}%" title="${esc(m.body)}"></span>`; }).join("");
    const hooked = hooksOf(ver).length > 0;
    return `${device(it, ver, `<div class="st-frame${vertical ? " vertical" : ""}"${hooked ? ' data-swipe="hooks"' : ""}>
        <div class="st-video-slot" id="st-video-slot"></div>
        ${screenOverlay(it, ver)}
        <div class="st-overlay${s.form?.target === "medium" ? " placing" : ""}" data-action="st-spot">${spots}${spot}</div>
        ${hookBar(ver)}
        ${url ? "" : `<div class="st-nomedia"><p>${hook ? `Das Video von Hook ${esc(hook.label)} ist nicht verfügbar.` : ver.source?.kind === "r2" ? "Das Video liegt in Cloudflare R2, ist aber gerade nicht erreichbar." : ver.source?.kind === "removed" ? "Das Video wurde aus dem Speicher entfernt (alte Fassung, veröffentlicht oder storniert)." : "Kein Video verfügbar."}</p><button class="btn" data-action="st-local">Video vom PC öffnen</button></div>`}
      </div>`)}
      <div class="st-timeline" data-action="st-scrub">${ticks}${mticks}<span class="st-playhead" id="st-playhead"></span></div>
      <div class="st-time"><b id="st-time">${fmtTime(video.currentTime || 0)}</b><span class="muted" id="st-scene">${hook ? `Hook ${esc(hook.label)}` : esc(sceneAt(ver.scenes, video.currentTime || 0)?.label ?? "")}</span><span class="muted">${fmtTime(dur)}</span></div>
      ${hooked ? `<p class="small st-hook-hint">${hook ? `Hook ${esc(hook.label)}: nur der neue Anfang, in Schlaufe. Marker gelten für Hook ${esc(hook.label)}.` : `Dieses Reel hat ${hooksOf(ver).length === 1 ? "einen neuen Anfang (Hook B)" : "zwei neue Anfänge (Hook B und C)"}. Nach A im iPhone nach oben wischen oder «▲ Hook ${esc(hooksOf(ver)[0].label)}» tippen.`} Ein Freigeben gilt für A, B und C zusammen.</p>` : ""}
      <div class="st-controls">
        <button class="btn ghost" data-action="st-key" data-value="sceneBack" title="Zum Szenenanfang">⏮</button>
        <button class="btn ghost" data-action="st-key" data-value="back" title="Zurück (Pfeil links)">−${arrowStep(it.format)} s</button>
        <button class="btn" data-action="st-key" data-value="toggle" title="Start / Pause (Leertaste)" id="st-play">${video.paused ? "▶" : "❚❚"}</button>
        <button class="btn ghost" data-action="st-key" data-value="stop" title="Stopp">■</button>
        <button class="btn ghost" data-action="st-key" data-value="fwd" title="Vor (Pfeil rechts)">+${arrowStep(it.format)} s</button>
        <button class="btn ghost" data-action="st-key" data-value="sceneFwd" title="Nächste Szene">⏭</button>
        <button class="btn ghost" data-action="st-key" data-value="frameBack" title="Ein Bild zurück (Komma, in der Pause)">‹|</button>
        <button class="btn ghost" data-action="st-key" data-value="frameFwd" title="Ein Bild vor (Punkt, in der Pause)">|›</button>
        <button class="btn ghost" data-action="st-sound" id="st-sound" title="Ton ein/aus">${video.muted ? "🔇" : "🔊"}</button>
        <button class="btn st-mark" data-action="st-key" data-value="mark" title="Marker (M)">● Marker</button>
      </div>
      <div class="st-rates" role="group" aria-label="Geschwindigkeit">
        <button class="btn ghost" data-action="st-rate" data-value="-1" title="25 % langsamer"${rate <= RATE_MIN ? " disabled" : ""}>− 25 %</button>
        <button class="chip${rate === 1 ? " on" : ""}" data-action="st-rate" data-value="0" title="Zurück auf 100 %">${Math.round(rate * 100)} %</button>
        <button class="btn ghost" data-action="st-rate" data-value="1" title="25 % schneller"${rate >= RATE_MAX ? " disabled" : ""}>+ 25 %</button>
      </div>
      ${rate < 0.5 || rate > 2 ? `<p class="small warn-text">Bei ${rate * 100} % spielen Safari und das iPhone keinen Ton ab, Chrome nur verzerrt. Für den Ton 100 % wählen.</p>` : ""}
      ${saveRow(it, ver, "video")}
      ${url && ver.source?.kind !== "local" ? `<p class="small"><button class="link" data-action="st-local">${hook ? `Hook ${esc(hook.label)}` : "Video"} stattdessen vom PC öffnen</button></p>` : ""}
      <p class="small" id="st-audio"></p>
      <p class="muted small st-keys">Version ${typeof __BUILD__ === "string" ? __BUILD__ : "dev"} · Leertaste Start/Pause · ← → ${arrowStep(it.format)} s · , . ein Bild (in der Pause) · M Marker · Klick aufs Bild: Vollbild, beim Marker: Stelle</p>`;
  }

  function pagesView(it, ver, ms) {
    const s = st();
    const pages = data.pageUrls(ver.source);
    const p = Math.min(s.page, Math.max(0, pages.length - 1));
    const spots = ms.filter((m) => m.target === "medium" && m.page === p && m.x != null).map((m) => `<span class="st-spot st-m-${m.status}" style="left:${m.x}%;top:${m.y}%" title="${esc(m.body)}"></span>`).join("");
    const spot = s.form?.x != null && s.form.page === p ? `<span class="st-spot form" style="left:${s.form.x}%;top:${s.form.y}%"></span>` : "";
    const story = it.format === "story";
    return `${device(it, ver, `<div class="st-frame vertical pages${s.lightbox ? " st-fs" : ""}" data-swipe="pages">${s.lightbox ? `<button class="st-fs-close" data-action="st-fs-close" aria-label="Vollbild schliessen">×</button>` : ""}${pages.length ? `<img src="${esc(pages[p])}" alt="Seite ${p + 1}" draggable="false">` : `<p class="note">Keine Bilder.</p>`}
        ${story ? screenOverlay(it, ver, p, pages.length) : ""}
        <div class="st-overlay${s.form?.target === "medium" ? " placing" : ""}" data-action="st-spot">${spots}${spot}</div>
        ${pages.length > 1 && !story ? `<span class="ig-dots" aria-hidden="true">${pages.map((_, i) => `<i class="${i === p ? "on" : ""}"></i>`).join("")}</span>` : ""}</div>`)}
      <div class="st-strip">${pages.map((u, i) => `<button class="st-thumb${i === p ? " on" : ""}" data-action="st-page" data-value="${i}"><img src="${esc(u)}" alt="Seite ${i + 1}"><span>${i + 1}${ms.some((m) => m.page === i) ? " ●" : ""}</span></button>`).join("")}</div>
      <div class="st-controls"><button class="btn ghost" data-action="st-key" data-value="prevPage">‹ Seite</button><span class="muted">${p + 1} / ${pages.length}</span>
        <button class="btn ghost" data-action="st-key" data-value="nextPage">Seite ›</button><button class="btn st-mark" data-action="st-key" data-value="mark">● Marker</button></div>
      ${saveRow(it, ver, "pages", pages.length)}
      <p class="muted small st-keys">Im iPhone wischen oder ← → Seite · M Marker · Klick aufs Bild: Vollbild, beim Marker: Stelle</p>`;
  }

  function formView(it) {
    const f = st().form;
    if (!f) return `<div class="st-quick"><button class="btn ghost" data-action="st-mark-target" data-value="general">Rückmeldung zum ganzen Beitrag</button></div>`;
    const where = f.target !== "medium" ? TARGETS[f.target] : f.page != null ? `Seite ${f.page + 1}` : `${f.variant ? `Hook ${f.variant} · ` : ""}${fmtTime(f.at)}${f.scene_label ? ` · ${f.scene_label}` : ""}`;
    return `<form class="st-form card" data-form="st-marker">
      <div class="st-form-head"><b>${f.id ? "Marker ändern" : "Neuer Marker"}</b><span class="muted small">${esc(where)}${f.x != null ? " · Stelle gesetzt" : f.target === "medium" ? " · Klick ins Bild für die Stelle" : ""}</span></div>
      <div class="chips">${Object.entries(CATEGORIES).map(([k, l]) => `<button type="button" class="chip${f.category === k ? " on" : ""}" data-action="st-cat" data-value="${k}">${esc(l)}</button>`).join("")}</div>
      <textarea name="st-body" rows="3" placeholder="Was soll anders sein?" required>${esc(f.body ?? "")}</textarea>
      <div class="row-right"><button class="btn">Speichern</button><button type="button" class="btn ghost" data-action="st-cancel">Abbrechen</button></div>
    </form>`;
  }

  function markerList(it, ver, ms) {
    if (!ms.length) return `<p class="muted small">Noch keine Marker.${it.status === "review1" ? " Mit M oder «● Marker» setzen." : ""}</p>`;
    const review2 = it.status === "review2";
    return `<ul class="st-markers">${ms.map((m) => {
      const p = placed(m, ver);
      const where = `${m.variant ? `Hook ${m.variant} · ` : ""}${m.target !== "medium" ? TARGETS[m.target] : m.page != null ? `Seite ${m.page + 1}` : p.removed ? "Szene entfernt" : fmtTime(p.at)}`;
      const jump = m.target === "medium" && (p.at != null || m.page != null);
      const editable = m.status === "draft";
      return `<li class="st-m st-m-${m.status}">
        <div class="st-m-top">${jump ? `<button class="link" data-action="st-seek" data-value="${m.page != null ? `p${m.page}` : p.at}" data-variant="${esc(m.variant ?? "")}">${esc(where)}</button>` : `<b class="small">${esc(where)}</b>`}
          <span class="muted small">${esc(CATEGORIES[m.category] ?? m.category)}</span><span class="pill st-m-${m.status}">${esc(MARKER_STATUS[m.status])}</span></div>
        ${(() => { const t = splitFollowUps(m.body); return `<p>${esc(t.body)}</p>${t.followUps.map((f) => `<p class="st-follow-txt"><b>Noch nicht:</b> ${esc(f)}</p>`).join("")}`; })()}
        ${m.note ? `<p class="st-note"><b>Claude:</b> ${esc(m.note)}</p>` : ""}
        ${m.scope ? `<p class="muted small">Regel: ${esc(SCOPES[m.scope])}${m.rule ? ` · ${esc(m.rule)}` : ""}</p>` : ""}
        <div class="st-m-actions">${editable ? `<button class="link" data-action="st-edit" data-id="${esc(m.id)}">Ändern</button><button class="link danger" data-action="st-del" data-id="${esc(m.id)}">Löschen</button>` : ""}
          ${review2 && ["done", "rejected", "ok", "not_yet"].includes(m.status) ? `<button class="btn ghost${m.status === "ok" ? " on" : ""}" data-action="st-judge" data-id="${esc(m.id)}" data-value="ok">ok</button><button class="btn ghost${m.status === "not_yet" ? " on" : ""}" data-action="st-judge" data-id="${esc(m.id)}" data-value="not_yet">noch nicht</button>` : ""}
          ${review2 && m.status === "not_yet" && st().followUp !== m.id ? `<button class="link" data-action="st-follow" data-id="${esc(m.id)}">Kommentar dazu</button>` : ""}</div>
        ${review2 && st().followUp === m.id ? `<form class="st-follow" data-form="st-follow" data-id="${esc(m.id)}">
          <textarea name="st-follow" rows="3" placeholder="Was ist noch nicht gut?" required>${esc(st().followText ?? "")}</textarea>
          <div class="row-right"><button class="btn">Speichern</button><button type="button" class="btn ghost" data-action="st-follow-cancel">Ohne Kommentar</button></div></form>` : ""}
      </li>`;
    }).join("")}</ul>`;
  }

  // the buttons sit in the top bar (topAction); here only the count of Christoph's points while Claude works
  function actions(it, ms) {
    const n = ["idea_ok", "draft_done", "work"].includes(it.status) ? openCount(ms) : 0;
    return n ? `<p class="note small">${n} ${n === 1 ? "Punkt" : "Punkte"} von dir in Arbeit.</p>` : "";
  }

  // D4: the whole package of the version: title/thumbnail choice, texts, chapters, shorts, Claude's assumptions
  function packageView(it, ver) {
    const m = ver.meta ?? {};
    const block = (target, label, text) => text ? `<div class="st-pkg-item"><div class="st-pkg-head"><b>${esc(label)}</b><button class="link" data-action="st-mark-target" data-value="${target}">Marker</button></div><p class="st-pkg-text">${esc(text)}</p></div>` : "";
    const locked = it.status === "approved";
    const titles = (m.titles ?? []).length ? `<div class="st-pkg-item"><div class="st-pkg-head"><b>Titel${m.titles.length > 1 ? " (auswählen)" : ""}</b><button class="link" data-action="st-mark-target" data-value="title">Marker</button></div>
      ${m.titles.map((t, i) => `<label class="st-choice"><input type="radio" name="st-title" data-action="st-choose" data-kind="chosen_title" data-value="${i}"${(m.chosen_title ?? 0) === i ? " checked" : ""}${locked ? " disabled" : ""}> ${esc(t)}</label>`).join("")}</div>` : "";
    const thumbs = (m.thumbnails ?? []).length ? `<div class="st-pkg-item"><div class="st-pkg-head"><b>Titelbild${m.thumbnails.length > 1 ? " (auswählen)" : ""}</b><button class="link" data-action="st-mark-target" data-value="thumbnail">Marker</button></div>
      <div class="st-strip">${m.thumbnails.map((t, i) => { const u = st().urls[`${ver.id}#t${i}`]; return `<button class="st-thumbpick${(m.chosen_thumbnail ?? 0) === i ? " on" : ""}" data-action="st-choose" data-kind="chosen_thumbnail" data-value="${i}"${locked ? " disabled" : ""}>${u ? `<img class="st-thumbimg" src="${esc(u)}" alt="Titelbild ${i + 1}">` : `<span class="muted small">${esc(t?.name ?? `Bild ${i + 1}`)}<br>(nur am PC)</span>`}</button>`; }).join("")}</div></div>` : "";
    const shorts = (m.shorts ?? []).length ? `<div class="st-pkg-item"><b>Shorts daraus</b><ul class="small">${m.shorts.map((s) => `<li>${esc(s.title ?? s.label ?? "")}${s.start != null ? ` · ${fmtTime(s.start)} bis ${fmtTime(s.end)}` : ""}</li>`).join("")}</ul></div>` : "";
    const assumptions = (m.assumptions ?? []).length ? `<div class="st-pkg-item"><b>Annahmen von Claude</b><ul class="small">${m.assumptions.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>` : "";
    const body = [titles, thumbs, block("caption", "Caption", m.caption), block("description", "Beschreibung", m.description), block("description", "Kapitel", m.chapters),
      block("first_comment", "Erster Kommentar", m.first_comment), block("quiz", "Quiz-Antworten", (m.quiz_correct_replies ?? []).join("\n")), shorts, assumptions].join("");
    return body ? `<section class="card st-pkg"><h3>Paket</h3>${body}</section>` : "";
  }

  // ---------- video glue ----------
  function afterRender() {
    const slot = document.getElementById("st-video-slot");
    if (slot && video.parentElement !== slot) slot.appendChild(video);
    const ask = st().toRequests ? document.querySelector(".st-req") : null;   // from the card «Fragen von Claude»
    if (ask) { st().toRequests = false; ask.scrollIntoView({ block: "center" }); }
    tick();
  }
  function tick() {
    const it = item();
    const ver = it && current(it);
    const el = document.getElementById("st-time");
    if (!el || !ver) return;
    const hook = hookOf(ver);
    // a hook plays only its new start, again and again
    if (hook && !video.paused && video.currentTime >= hook.hook_seconds) video.currentTime = 0;
    // timeupdate comes only about 4 times a second: the last bit before the end is timed exactly
    else if (hook && !video.paused && !loopTimer && hook.hook_seconds - video.currentTime < 0.35) {
      loopTimer = setTimeout(() => {
        loopTimer = 0;
        const h = hookOf(current(item()));
        if (h && !video.paused && video.currentTime >= h.hook_seconds - 0.08) video.currentTime = 0;
      }, Math.max(0, (hook.hook_seconds - video.currentTime) * 1000 / (video.playbackRate || 1)));
    }
    const t = video.currentTime || 0;
    el.textContent = fmtTime(t);
    const sc = document.getElementById("st-scene");
    if (sc) sc.textContent = hook ? `Hook ${hook.label}` : sceneAt(ver.scenes, t)?.label ?? "";
    const ph = document.getElementById("st-playhead");
    const dur = hook ? hook.hook_seconds : ver.duration || video.duration || 0;
    if (ph && dur) ph.style.left = `${(t / dur) * 100}%`;
    const play = document.getElementById("st-play");
    if (play) play.textContent = video.paused ? "▶" : "❚❚";
    const snd = document.getElementById("st-sound");
    if (snd) snd.textContent = video.muted || video.volume === 0 ? "🔇" : "🔊";
    // after a moment of playing: does the browser really decode sound? (Chrome counts bytes, Safari lists tracks)
    const au = document.getElementById("st-audio");
    if (au && !video.paused && video.currentTime > 0.8) {
      const bytes = video.webkitAudioDecodedByteCount;
      const has = bytes != null ? bytes > 0 : video.audioTracks ? video.audioTracks.length > 0 : video.mozHasAudio ?? null;
      au.textContent = video.muted ? "Ton ist ausgeschaltet (🔇 antippen)." : has === false ? "Dieses Video hat keine Tonspur, oder der Browser spielt sie bei dieser Geschwindigkeit nicht ab." : has ? `Ton läuft (Lautstärke ${Math.round(video.volume * 100)} %). Hörst du nichts, Lautstärke am Gerät oder Stummschaltung des Tabs prüfen.` : "";
    }
    for (const s of document.querySelectorAll(".st-spot[data-at]")) s.classList.toggle("near", Math.abs(Number(s.dataset.at) - t) < 1.5);
  }
  for (const ev of ["timeupdate", "play", "pause", "seeked", "loadedmetadata", "volumechange"]) video.addEventListener(ev, tick);
  let raf = 0;
  video.addEventListener("play", () => { const f = () => { tick(); if (!video.paused) raf = requestAnimationFrame(f); }; raf = requestAnimationFrame(f); });
  video.addEventListener("pause", () => cancelAnimationFrame(raf));

  function seek(t) {
    const it = item();
    const ver = it && current(it);
    const dur = hookOf(ver)?.hook_seconds || ver?.duration || video.duration || 0;
    video.currentTime = Math.max(0, dur ? Math.min(dur, t) : t);
    tick();
  }

  function act(action) {
    const it = item();
    if (!it) return false;
    const ver = current(it);
    const fps = ver?.fps || 30;
    const step = arrowStep(it.format);
    switch (action) {
      case "toggle": if (video.paused) video.play().catch(() => toast("Video lässt sich nicht abspielen.")); else video.pause(); return true;
      case "stop": video.pause(); seek(0); return true;
      case "back": seek(video.currentTime - step); return true;
      case "fwd": seek(video.currentTime + step); return true;
      case "frameBack": if (video.paused) seek(video.currentTime - 1 / fps); return true;
      case "frameFwd": if (video.paused) seek(video.currentTime + 1 / fps); return true;
      case "sceneBack": seek(sceneJump(ver?.scenes, video.currentTime, -1, ver?.duration)); return true;
      case "sceneFwd": seek(sceneJump(ver?.scenes, video.currentTime, 1, ver?.duration || video.duration)); return true;
      case "prevPage": st().page = Math.max(0, st().page - 1); render(); return true;
      case "nextPage": st().page = Math.min(data.pageUrls(ver?.source).length - 1, st().page + 1); render(); return true;
      case "mark": startMarker(it, "medium"); return true;
      case "hookNext": return setHook(st().hook == null ? 0 : st().hook + 1);
      case "hookPrev": return st().hook == null ? false : setHook(st().hook - 1);
      case "blur": document.activeElement?.blur?.(); return true;
      default: return false;
    }
  }

  function startMarker(it, target) {
    const ver = current(it);
    if (!ver) return;
    video.pause();
    const base = { item_id: it.id, version: ver.version, target, category: target === "medium" ? "picture" : "text", body: "", x: null, y: null };
    if (target === "medium" && pagesOf(it)) st().form = { ...base, page: st().page, at: null };
    else if (target === "medium" && hookOf(ver)) {
      // on a hook: the time within its clip, no scene (the scenes belong to A)
      st().form = { ...base, variant: hookOf(ver).label, at: Math.round((video.currentTime || 0) * 1000) / 1000, page: null, scene_id: null, offset_s: null };
    } else if (target === "medium") {
      const t = Math.round((video.currentTime || 0) * 1000) / 1000;
      const a = anchor(ver.scenes, t);
      st().form = { ...base, at: t, page: null, ...a, scene_label: sceneAt(ver.scenes, t)?.label ?? null };
    } else st().form = { ...base, at: null, page: null, scene_id: null, offset_s: null };
    render();
    setTimeout(() => document.querySelector('[name="st-body"]')?.focus(), 0);
  }

  // ---------- events ----------
  const inText = (el) => !!el?.closest?.("input, textarea, select, [contenteditable='true']");
  function onKeydown(e) {
    if (S.tab === "studio" && st().lightbox && e.key === "Escape") { e.preventDefault(); lightbox(false); return true; }
    if (S.tab !== "studio" || S.sheet || S.search?.open || document.fullscreenElement || !item() || e.ctrlKey || e.metaKey || e.altKey) return false;
    // hook tests: ↓ the next hook (like swiping up in the phone), ↑ back
    if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !inText(e.target) && hooksOf(current(item())).length) {
      e.preventDefault();
      return act(e.key === "ArrowDown" ? "hookNext" : "hookPrev") || true;
    }
    const a = keyAction({ key: e.key, inText: inText(e.target), format: pagesOf(item()) ? "carousel" : item().format, paused: video.paused });
    if (!a) return false;
    e.preventDefault();
    return act(a);
  }

  function openItem(id, round = null) {
    st().itemId = id;
    st().round = round;
    st().page = 0;
    st().form = null;
    st().mediaFor = null;
    st().hook = null;
    video.pause();
    location.hash = `#studio/${id}`;
  }

  const WRITES = new Set(["st-req", "st-approve", "st-finish", "st-again", "st-idea-ok", "st-idea-drop", "st-judge", "st-del", "st-choose"]);
  async function onClick(action, el) {
    if (!WRITES.has(action)) return handleClick(action, el);
    if (busy) return true;
    busy = true;
    try { return await handleClick(action, el); } finally { busy = false; }
  }
  async function handleClick(action, el) {
    const s = st();
    const id = el.dataset.id;
    switch (action) {
      case "st-filter": s.filter = el.dataset.value; break;
      case "st-open": openItem(id); return true;
      case "st-close": s.itemId = null; s.round = null; s.hook = null; video.pause(); location.hash = "#studio"; return true;
      case "st-round": {
        const list = roundOrder(items().filter((i) => LOOKING.includes(i.status) && (s.filter === "all" || i.channel === s.filter)));
        if (list.length) openItem(list[0].id, { ids: list.map((i) => i.id), idx: 0 });
        return true;
      }
      case "st-round-step": {
        const r = s.round;
        if (!r) return true;
        const idx = Math.max(0, Math.min(r.ids.length - 1, r.idx + Number(el.dataset.value)));
        openItem(r.ids[idx], { ...r, idx });
        return true;
      }
      case "st-key": act(el.dataset.value); return true;
      case "st-hook": act(Number(el.dataset.value) > 0 ? "hookNext" : "hookPrev"); return true;
      case "st-day": openDay(el.dataset.channel, el.dataset.value); return true;
      case "st-sound":
        video.muted = !video.muted;
        if (!video.muted && video.volume === 0) video.volume = 1;
        break;
      case "st-full": full(); return true;
      case "st-rate": {
        const step = Number(el.dataset.value);
        rate = step === 0 ? 1 : clampRate(rate + step * RATE_STEP);
        video.playbackRate = rate;
        break;
      }
      case "st-local": { const it = item(); if (it) pickLocal(current(it)); return true; }
      case "st-save": saveMedia(el.dataset.value); return true;
      case "st-save-share": shareSaved(); return true;
      case "st-save-cancel": s.save = null; break;
      case "st-seek": {
        const v = String(el.dataset.value);
        if (v.startsWith("p")) { s.page = Number(v.slice(1)); break; }
        video.pause();
        // a marker on another version (A, Hook B, Hook C): switch there first, jump once the clip is loaded
        const it = item(), ver = it && current(it);
        const want = el.dataset.variant || null;
        if (ver && el.dataset.variant !== undefined && want !== variantOf(ver)) {
          const n = want ? hooksOf(ver).findIndex((h) => h.label === want) : -1;
          if (!want || n >= 0) { pendingSeek = Number(v); setHook(want ? n : null); delete video.dataset.autoplay; return true; }
        }
        seek(Number(v));
        return true;
      }
      case "st-page": s.page = Number(el.dataset.value); break;
      case "st-fs-close": lightbox(false); return true;
      case "st-mark-target": { const it = item(); if (it) startMarker(it, el.dataset.value); return true; }
      case "st-cat": if (s.form) s.form.category = el.dataset.value; break;
      case "st-choose": {
        const it = item(), ver = it && current(it);
        if (!ver) return true;
        if (ver.metaFull === false && !(await ensureMeta(it))) return true;   // never write back a partial meta
        try { await wrote(() => (data.DEMO_MODE ? data.setVersionMeta(ver.id, { ...ver.meta, [el.dataset.kind]: Number(el.dataset.value) }) : data.setVersionMetaKey(ver.id, el.dataset.kind, Number(el.dataset.value)))); } catch (err) { toast(errorText(err)); }
        return true;
      }
      case "st-cancel": s.form = null; break;
      case "st-edit": { const m = (s.value?.markers ?? []).find((x) => x.id === id); if (m) s.form = { ...m }; break; }
      case "st-del":
        if (!confirm("Diesen Marker löschen?")) return true;
        try { await wrote(() => data.deleteMarker(id), "markers"); } catch (err) { toast(errorText(err)); }
        return true;
      case "st-judge":
        try { await wrote(() => data.judgeMarker(id, el.dataset.value), "markers"); } catch (err) { toast(errorText(err)); }
        // «noch nicht»: right away a field for what is still wrong (Christoph 29.10.2026)
        if (el.dataset.value === "not_yet") { s.followUp = id; s.followText = ""; } else if (s.followUp === id) s.followUp = null;
        render();
        setTimeout(() => document.querySelector('textarea[name="st-follow"]')?.focus(), 0);
        return true;
      case "st-follow": s.followUp = id; s.followText = ""; render(); setTimeout(() => document.querySelector('textarea[name="st-follow"]')?.focus(), 0); return true;
      case "st-follow-cancel": s.followUp = null; render(); return true;
      case "st-finish": {
        const it = item();
        try {
          await wrote(() => data.finishReview(it));
          toast(it.status === "draft" ? "Danke. Claude macht jetzt das richtige Video." : "Sichtung abgeschlossen. Claude setzt die Marker um.");
          nextInRound();
        } catch (err) { toast(errorText(err)); }
        return true;
      }
      case "st-idea-ok": case "st-idea-drop": {
        const it = items().find((i) => i.id === id);
        if (!it) return true;
        const ok = action === "st-idea-ok";
        const note = ok ? "" : prompt("Was passt nicht? Claude schlägt dann eine andere Idee vor. (leer lassen geht auch)");
        if (note === null) return true;
        try { await wrote(() => data.judgeIdea(it, ok, note.trim())); toast(ok ? (it.day ? "Idee ok. Claude macht den Entwurf." : "Idee ok. Sie liegt jetzt im Pool.") : "Verworfen. Claude schlägt eine andere Idee vor."); if (S.tab === "briefing") nextInRound(); } catch (err) { toast(errorText(err)); }
        return true;
      }
      case "st-req":
        try { await wrote(() => data.answerRequest(id, el.dataset.value), "runs"); toast(el.dataset.value === "approved" ? "Ok. Der zuständige Chat macht weiter." : "Abgelehnt."); } catch (err) { toast(errorText(err)); }
        return true;
      case "st-fold": s.weeksOpen = { ...s.weeksOpen, [id]: el.dataset.value === "1" }; break;
      case "st-block": {
        const n = Number(el.dataset.value);
        s.blockStart = addDaysIso(s.blockStart ?? mondayOf(today()), n);
        break;
      }
      case "st-again": {
        const it = item();
        try {
          await wrote(() => data.finishReview(it));   // new drafts become open; «noch nicht» stays for Claude
          toast("Zurück an Claude. Die nächste Fassung zeigt nur diese Punkte.");
          nextInRound();
        } catch (err) { toast(errorText(err)); }
        return true;
      }
      case "st-approve": await approve(item()); return true;
      case "st-withdraw": await withdraw(item()); return true;
      default: return false;
    }
    render();
    return true;
  }

  function nextInRound() {
    // shown inside the briefing: stay there, the briefing goes on to its next point
    if (S.tab === "briefing" && st().onDone) { const it = item(); video.pause(); st().onDone(it?.status, it ? index.open.get(it.id) ?? 0 : 0); return; }
    const r = st().round;
    if (r && r.idx < r.ids.length - 1) openItem(r.ids[r.idx + 1], { ...r, idx: r.idx + 1 });
    else { st().itemId = null; st().round = null; location.hash = "#studio"; render(); }
  }

  // «Freigeben» = the Social approval with all its checks; without a draft yet (long video before the import) the
  // studio remembers it with the content hash, and the import takes it over only if the content is unchanged
  async function approve(it) {
    if (!it) return;
    if (!(await ensureMeta(it))) return;   // the chosen title / picture are in the whole meta
    const ver = current(it);
    const done = { status: "approved", approved_at: new Date().toISOString() };
    try {
      if (it.social_post_id) {
        // a long video: the title and title picture Christoph chose here go into the draft first
        // and the draft must hold exactly this cut (the video in R2 of the version Christoph looked at)
        // (an older cut still in the draft, even an approved one, is swapped for this one in approvePost, 26.12.2026)
        const cut = ver?.source?.kind === "r2" ? { path: ver.source.key, bytes: ver.source.bytes ?? null, duration: ver.duration ?? null, captions: ver.meta?.captions_key ?? null } : null;
        if (!(await approvePost(it.social_post_id, it.format === "video_long" ? chosenPatch(ver?.meta) : null, cut))) return;
        // the post is approved now; the studio step must follow, one retry if the network hiccups
        await wrote(() => data.setItem(it.id, done).catch(() => data.setItem(it.id, done)));
      } else {
        if (!confirm("Freigeben? Der Entwurf existiert noch nicht. Der Import übernimmt deine Freigabe, aber nur, wenn der Inhalt genau dieser Fassung entspricht.")) return;
        await wrote(() => data.setItem(it.id, { ...done, approved_hash: ver?.hash ?? null }));
        toast("Freigabe gemerkt.");
      }
      nextInRound();
    } catch (err) {
      toast(`${errorText(err)}${it.social_post_id ? " Der Beitrag selbst ist freigegeben, im Studio nochmals «Freigeben» tippen." : ""}`);
    }
  }

  // «Freigabe zurückziehen»: the post goes back to a draft (not published), the studio back to Sichtung 2,
  // so the chat can upload a new version and Christoph approves again
  async function withdraw(it) {
    if (!it || it.status !== "approved") return;
    if (!confirm("Freigabe zurückziehen? Der Beitrag geht nicht raus, bis du wieder freigibst.")) return;
    try {
      if (it.social_post_id) await withdrawPost(it.social_post_id);
      await wrote(() => data.setItem(it.id, { status: "review2", approved_at: null, approved_hash: null }));
      toast("Freigabe zurückgezogen. Der zuständige Chat kann die neue Fassung hochladen.");
    } catch (err) { toast(errorText(err)); }
    render();
  }

  // swipe through the pages inside the phone like on Instagram (finger or mouse drag); the click that
  // follows a swipe must not open full screen or place a marker spot
  let swipe = null, swiped = 0;
  // a reel with hooks: swipe up = the next hook (B, then C), swipe down = back (like the Reels feed)
  document.addEventListener("pointerdown", (e) => {
    const area = e.isPrimary && e.target.closest?.('[data-swipe="pages"], [data-swipe="hooks"]');
    swipe = area ? { x: e.clientX, y: e.clientY, hooks: area.dataset.swipe === "hooks" } : null;
  });
  document.addEventListener("pointerup", (e) => {
    if (!swipe) return;
    const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
    const hooks = swipe.hooks;
    swipe = null;
    if (hooks) {
      if (Math.abs(dy) < 40 || Math.abs(dy) < Math.abs(dx) * 1.5) return;
      swiped = Date.now();
      act(dy < 0 ? "hookNext" : "hookPrev");
      return;
    }
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    swiped = Date.now();
    act(dx < 0 ? "nextPage" : "prevPage");
  });
  document.addEventListener("pointercancel", () => { swipe = null; });

  // click into the paused picture: the spot of the marker being written (x/y in percent)
  function onPointer(e) {
    if (Date.now() - swiped < 400) return true;
    const ov = e.target.closest?.('[data-action="st-spot"]');
    const tl = e.target.closest?.('[data-action="st-scrub"]');
    if (tl && !e.target.closest(".st-mtick")) {
      const it = item();
      const ver = it && current(it);
      const r = tl.getBoundingClientRect();
      const dur = hookOf(ver)?.hook_seconds || ver?.duration || video.duration || 0;
      if (dur) seek(((e.clientX - r.left) / r.width) * dur);
      return true;
    }
    if (!ov) return false;
    const f = st().form;
    if (!f || f.target !== "medium") {
      full();
      return true;
    }
    const r = ov.getBoundingClientRect();
    f.x = Math.round(((e.clientX - r.left) / r.width) * 1000) / 10;
    f.y = Math.round(((e.clientY - r.top) / r.height) * 1000) / 10;
    render();
    return true;
  }

  async function onSubmit(form) {
    if (form.dataset.form === "st-follow") {
      const text = form.elements["st-follow"].value.trim();
      if (!text) return true;
      try {
        await wrote(() => data.followUpMarker(form.dataset.id, text), "markers");
        st().followUp = null; st().followText = "";
      } catch (err) { toast(errorText(err)); }
      render();
      return true;
    }
    if (form.dataset.form !== "st-marker") return false;
    const f = st().form;
    const body = form.elements["st-body"].value.trim();
    if (!f || !body) return true;
    try {
      await wrote(() => data.saveMarker({ ...f, body }), "markers");
      st().form = null;
    } catch (err) { toast(errorText(err)); }
    render();
    return true;
  }
  function onInput(e) {
    if (e.target.name === "st-body" && st().form) { st().form.body = e.target.value; return true; }
    if (e.target.name === "st-follow") { st().followText = e.target.value; return true; }
    return false;
  }

  const setItemFromRoute = (id) => {
    if (id === "fragen") { st().toRequests = true; id = null; }
    else if (Object.hasOwn(TURN, id ?? "")) {   // several posts behind one card: go through them with «Weiter»
      const ids = TURN[id]().map((i) => i.id);
      st().round = ids.length ? { ids, idx: 0, name: "Punkt" } : null;
      id = ids[0] ?? null;
      history.replaceState(null, "", id ? `#studio/${id}` : "#studio");   // «back» goes to «Für dich», not here again
    }
    if (id && id !== st().itemId) { st().itemId = id; st().form = null; st().mediaFor = null; st().page = 0; st().lightbox = false; st().hook = null; }
    if (!id) { st().itemId = null; st().round = null; st().lightbox = false; video.pause(); }
  };

  return { load, view, planView, prognoseView, afterRender, onClick, onKeydown, onPointer, onSubmit, onInput, badge, agenda, dueToday, itemForPost, setItemFromRoute, embed, feedback, refStatus };
}
