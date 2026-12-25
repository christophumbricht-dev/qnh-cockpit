import { test } from "node:test";
import assert from "node:assert/strict";
import { mediaWithR2, r2Plan, r2Removed, reelKey, reelMoves, reelToR2, sameFile } from "../scripts/studio-lib.mjs";
import { CliError, approvalCarriesOver, checkMeta, checkScenes, itemFromPost, rejectPatch, resolvePatch, sha256, slugOf, statusAfterNewVersion,
  summary, versionFromPost, workMarkers } from "../scripts/studio-lib.mjs";

test("slugOf makes package folders studio names", () => {
  assert.equal(slugOf("2026-11-08_Panel-1"), "2026-11-08_panel-1");
  assert.equal(slugOf("Föhn Langvideo"), "fohn-langvideo");
  assert.throws(() => slugOf("!"), CliError);
});

test("checkScenes keeps order and refuses broken scenes", () => {
  assert.deepEqual(checkScenes([{ id: "a", start: 0, end: 5 }, { id: "b", label: "B", start: 5, end: 9 }], 9.2),
    [{ id: "a", label: "a", start: 0, end: 5 }, { id: "b", label: "B", start: 5, end: 9 }]);
  assert.throws(() => checkScenes([{ id: "a", start: 0, end: 5 }, { id: "a", start: 5, end: 6 }]), /zweimal/);
  assert.throws(() => checkScenes([{ id: "a", start: 4, end: 5 }, { id: "b", start: 2, end: 6 }]), /vor dem Ende/);
  assert.throws(() => checkScenes([{ id: "a", start: 0, end: 50 }], 30), /nach dem Video/);
  assert.throws(() => checkScenes({}), CliError);
});

test("checkMeta normalises lists and checks title length and fps", () => {
  const m = checkMeta({ titles: "Föhn", shorts: ["Kurz"], fps: 30 });
  assert.deepEqual(m.titles, ["Föhn"]);
  assert.deepEqual(m.shorts, [{ title: "Kurz" }]);
  assert.throws(() => checkMeta({ titles: ["x".repeat(101)] }), /100/);
  assert.throws(() => checkMeta({ fps: 500 }), /fps/);
});

test("summary splits Christoph's and Claude's turn", () => {
  const items = [{ id: "1", status: "review1" }, { id: "2", status: "work" }, { id: "3", status: "approved" }, { id: "4", status: "review2" }];
  const markers = [{ item_id: "2", status: "open" }, { item_id: "2", status: "done" }, { item_id: "2", status: "not_yet" }];
  const s = summary(items, markers);
  assert.deepEqual(s.christoph.map((i) => i.id), ["1", "4"]);
  assert.equal(s.claude[0].open.length, 2);
  assert.equal(s.approved.length, 1);
});

test("workMarkers: open and «noch nicht», in order of page and time", () => {
  const ms = [{ id: "c", item_id: "x", status: "open", at: 30 }, { id: "a", item_id: "x", status: "not_yet", at: 2 }, { id: "d", item_id: "x", status: "draft", at: 1 },
    { id: "b", item_id: "x", status: "open", at: null, target: "caption" }];
  assert.deepEqual(workMarkers({ id: "x" }, ms).map((m) => m.id), ["b", "a", "c"]);
});

test("resolve and reject are done in the next version and need a reason", () => {
  assert.deepEqual(resolvePatch({ current_version: 2 }, " kürzer ", "all", "Keine Striche"),
    { status: "done", note: "kürzer", scope: "all", rule: "Keine Striche", done_version: 3 });
  assert.equal(resolvePatch({ current_version: 1 }, "ok").scope, null);
  assert.throws(() => resolvePatch({ current_version: 1 }, ""), CliError);
  assert.throws(() => resolvePatch({ current_version: 1 }, "x", "all"), /Regeltext/);
  assert.throws(() => resolvePatch({ current_version: 1 }, "x", "alle", "r"), /post, channel oder all/);
  assert.equal(rejectPatch({ current_version: 4 }, "Fakt stimmt").done_version, 5);
  assert.throws(() => rejectPatch({ current_version: 1 }, " "), CliError);
});

test("a new version: review 1 stays, otherwise review 2", () => {
  assert.equal(statusAfterNewVersion("review1"), "review1");
  assert.equal(statusAfterNewVersion("work"), "review2");
  assert.equal(statusAfterNewVersion("approved"), "review2");
});

test("versionFromPost and itemFromPost from a Social draft", () => {
  const reel = { id: "p1", kind: "reel", caption: "Oil pressure high\nmore", first_comment: "Answer?", scheduled_at: "2026-11-08T17:00:00Z",
    media: [{ path: "p1/a.mp4", type: "video/mp4", still: "p1/a.jpg", duration: 18.5 }] };
  const v = versionFromPost(reel, { assumptions: ["Musik −14 LUFS"] });
  assert.deepEqual(v.source, { kind: "storage", path: "p1/a.mp4", still: "p1/a.jpg" });
  assert.equal(v.duration, 18.5);
  assert.deepEqual(v.meta, { caption: reel.caption, first_comment: "Answer?", assumptions: ["Musik −14 LUFS"] });
  const it = itemFromPost(reel, { app_id: "leesidelab", platform: "instagram" }, "2026-11-08-panel-1");
  assert.deepEqual(it, { channel: "leesidelab/instagram", format: "reel", title: "Oil pressure high", slug: "2026-11-08-panel-1", day: "2026-11-08", social_post_id: "p1" });
  const car = versionFromPost({ kind: "carousel", media: [{ path: "a.jpg", type: "image/jpeg" }, { path: "b.jpg", type: "image/jpeg" }] });
  assert.deepEqual(car.source, { kind: "storage", pages: ["a.jpg", "b.jpg"] });
  const yt = itemFromPost({ id: "p2", kind: "reel", title: "Föhn", caption: "", media: [{ type: "video/mp4", duration: 340 }] }, { app_id: "leesidelab", platform: "youtube" }, "foehn");
  assert.equal(yt.format, "video_long");
});

test("a studio approval carries over only for exactly the approved content", () => {
  const bytes = Buffer.from("video");
  const h = sha256(bytes);
  const version = { hash: h, meta: { titles: ["A", "B"], chosen_title: 1, description: "Text" } };
  const item = { status: "approved", approved_hash: h };
  const draft = { videoHash: h, caption: "Text ", title: "B" };
  assert.equal(approvalCarriesOver(item, version, draft), true);
  assert.equal(approvalCarriesOver(item, version, { ...draft, title: "A" }), false);
  assert.equal(approvalCarriesOver(item, version, { ...draft, caption: "Text neu" }), false);
  assert.equal(approvalCarriesOver(item, version, { ...draft, videoHash: sha256(Buffer.from("other")) }), false);
  assert.equal(approvalCarriesOver({ ...item, status: "review2" }, version, draft), false);
  assert.equal(approvalCarriesOver({ ...item, approved_hash: "old" }, version, draft), false);
});

import { checkDraft, draftScenes, ideaRow, ideasOverview, planCheck, poolOf, wrap } from "../scripts/studio-lib.mjs";

test("ideaRow checks channel, day, title and pitch", () => {
  const r = ideaRow({ channel: "leesidelab/youtube", day: "2026-11-20", title: "Nebel im Mittelland", pitch: "Hochnebel" });
  assert.deepEqual(r, { channel: "leesidelab/youtube", format: "video_long", title: "Nebel im Mittelland", pitch: "Hochnebel", day: "2026-11-20", status: "idea", slug: "2026-11-20-nebel-im-mittelland" });
  assert.throws(() => ideaRow({ ...r, channel: "leesidelab" }), /Kanal/);
  assert.throws(() => ideaRow({ ...r, day: "20.11.2026" }), /YYYY/);
  assert.throws(() => ideaRow({ ...r, pitch: " " }), /worum/);
  assert.throws(() => ideaRow({ ...r, format: "movie" }), /format/);
});

test("ideasOverview: a dropped idea needs a replacement until another idea takes its day", () => {
  const items = [
    { id: 1, channel: "c/youtube", day: "2026-11-20", status: "dropped" },
    { id: 2, channel: "c/youtube", day: "2026-11-21", status: "dropped" },
    { id: 3, channel: "c/youtube", day: "2026-11-21", status: "idea" },
    { id: 4, channel: "c/youtube", day: "2026-11-22", status: "idea_ok" },
  ];
  const o = ideasOverview(items);
  assert.deepEqual([o.waiting.map((i) => i.id), o.accepted.map((i) => i.id), o.replace.map((i) => i.id)], [[3], [4], [1]]);
});

test("draft: scene times from the spoken lengths, checks and wrapping", () => {
  assert.deepEqual(draftScenes([{ id: "a" }, { id: "b", label: "B" }], [2, 3.25], 0.5),
    [{ id: "a", label: "a", start: 0, end: 2.5 }, { id: "b", label: "B", start: 2.5, end: 6.25 }]);
  assert.deepEqual(checkDraft({ scenes: [{ text: " Hi " }] }), [{ id: "s1", label: "s1", text: "Hi", image: null }]);
  assert.throws(() => checkDraft({ scenes: [] }), /scenes/);
  assert.throws(() => checkDraft({ scenes: [{ id: "a", text: "x" }, { id: "a", text: "y" }] }), /zweimal/);
  assert.equal(wrap("one two three four", 9), "one two\nthree\nfour");
});

import { pickIdea } from "../scripts/studio-lib.mjs";
test("pickIdea: the one idea of that day, else the furthest along, never a guess", () => {
  assert.equal(pickIdea([]), null);
  assert.equal(pickIdea([{ id: 1, status: "idea_ok" }]).id, 1);
  assert.equal(pickIdea([{ id: 1, status: "idea" }, { id: 2, status: "draft" }]).id, 2);
  assert.equal(pickIdea([{ id: 1, status: "draft" }, { id: 2, status: "draft" }]), null);
  assert.equal(pickIdea([{ id: 1, status: "dropped" }]), null);
});

import { adoptStatus, placeholderText } from "../scripts/studio-lib.mjs";
test("adoptStatus maps the Social plan to the Ablauf", () => {
  const ph = (p) => String(p.caption).startsWith("PLATZHALTER") && !(p.media ?? []).length;
  assert.equal(adoptStatus({ status: "draft", caption: "PLATZHALTER · Föhn", media: [] }, ph), "idea");
  assert.equal(adoptStatus({ status: "draft", caption: "Föhn", media: [{ path: "a.mp4" }] }, ph), "review1");
  assert.equal(adoptStatus({ status: "failed", caption: "x", media: [{ path: "a.mp4" }] }, ph), "review1");
  assert.equal(adoptStatus({ status: "approved", caption: "x", media: [{}] }, ph), "approved");
  assert.equal(adoptStatus({ status: "published", caption: "x", media: [{}] }, ph), "approved");
  assert.equal(adoptStatus({ status: "cancelled", caption: "x" }, ph), null);
  assert.deepEqual(placeholderText("PLATZHALTER · Föhn Teil 2\nWarum der Norden warm wird"), { title: "Föhn Teil 2", pitch: "Warum der Norden warm wird" });
  assert.deepEqual(placeholderText("PLATZHALTER · Unfall-Reel"), { title: "Unfall-Reel", pitch: "Unfall-Reel" });
});

import { dailyDue, requestRow, summaryOf } from "../scripts/studio-lib.mjs";
test("dailyDue: from 08:00 Swiss time, once per Swiss day", () => {
  assert.equal(dailyDue(new Date("2026-10-29T06:55:00Z"), null), false);            // 07:55 Zurich (CET)
  assert.equal(dailyDue(new Date("2026-10-29T07:00:00Z"), null), true);             // 08:00
  assert.equal(dailyDue(new Date("2026-10-29T07:05:00Z"), "2026-10-29T07:00:10Z"), false);
  assert.equal(dailyDue(new Date("2026-10-30T07:01:00Z"), "2026-10-29T07:00:10Z"), true);
  assert.equal(dailyDue(new Date("2026-07-01T06:01:00Z"), null), true);             // 08:01 summer time
});
test("summaryOf takes the report after ZUSAMMENFASSUNG:", () => {
  assert.equal(summaryOf("lots of work\nZUSAMMENFASSUNG: 2 Ideen, 1 Entwurf."), "2 Ideen, 1 Entwurf.");
  assert.equal(summaryOf(""), "(kein Bericht)");
  assert.equal(summaryOf("x".repeat(3000)).length, 1500);
});
test("requestRow: voicing needs sentences and credits", () => {
  assert.deepEqual(requestRow({ title: "Vertonen: Föhn", sentences: "12", credits: "1200" }), { kind: "voice", title: "Vertonen: Föhn", body: "", sentences: 12, credits: 1200, item_id: null });
  assert.throws(() => requestRow({ title: "Vertonen" }), /saetze/);
  assert.throws(() => requestRow({ title: "", sentences: 1, credits: 1 }), /titel/);
  assert.equal(requestRow({ title: "Frage", kind: "other" }).sentences, null);
});

// ---------- long YouTube video: the Social draft made by `upload` (video stays in R2) ----------
import { chosenPatch, youtubeDraftRow } from "../scripts/studio-lib.mjs";

const LONG_META = {
  titles: ["Your Body Lies in a Cloud. This Instrument Doesn't.", "Left or Right? The Instrument Mistake Pilots Still Fear"],
  thumbnails: [{ key: "studio/ah/v1/thumb_A.jpg", social: "P1/thumb-v1-0.jpg" }, { key: "studio/ah/v1/thumb_B.jpg", social: "P1/thumb-v1-1.jpg" }],
  description: "Fly into a cloud and your inner ear starts to lie.", first_comment: "At 10:33 …", lang: "en", publish_at: "2026-11-01T17:00",
};
const LONG_VERSION = { meta: LONG_META, source: { kind: "r2", key: "studio/ah/v1/video.mp4", bytes: 828e6 }, duration: 889.2 };

test("youtubeDraftRow: the draft of a long video points to R2, with title picture, captions, language and the planned time", () => {
  const row = youtubeDraftRow({ accountId: "acc", version: LONG_VERSION, video: { width: 1920, height: 1080 }, captionsKey: "studio/ah/v1/captions_en.srt" });
  assert.equal(row.title, LONG_META.titles[0]);
  assert.equal(row.cover_path, "P1/thumb-v1-0.jpg");
  assert.equal(row.scheduled_at, "2026-11-01T16:00:00.000Z"); // 17:00 Swiss winter time
  assert.deepEqual(row.media, [{ path: "studio/ah/v1/video.mp4", type: "video/mp4", source: "r2", bytes: 828e6, alt: "", width: 1920, height: 1080, duration: 889.2, captions: "studio/ah/v1/captions_en.srt", lang: "en" }]);
  assert.equal(row.first_comment, "At 10:33 …");
  assert.equal(row.made_for_kids, false);
  // Christoph chose title B and picture B in the studio
  const b = youtubeDraftRow({ accountId: "acc", version: { ...LONG_VERSION, meta: { ...LONG_META, chosen_title: 1, chosen_thumbnail: 1 } } });
  assert.deepEqual([b.title, b.cover_path], [LONG_META.titles[1], "P1/thumb-v1-1.jpg"]);
});

test("youtubeDraftRow refuses a draft YouTube would refuse or that has no time", () => {
  assert.throws(() => youtubeDraftRow({ accountId: "a", version: { ...LONG_VERSION, meta: { ...LONG_META, titles: [] } } }), /Titel/);
  assert.throws(() => youtubeDraftRow({ accountId: "a", version: { ...LONG_VERSION, meta: { ...LONG_META, description: "ä".repeat(3000) } } }), /Beschreibung/);
  assert.throws(() => youtubeDraftRow({ accountId: "a", version: { ...LONG_VERSION, meta: { ...LONG_META, publish_at: undefined } } }), /publish_at/);
  const kids = youtubeDraftRow({ accountId: "a", version: { ...LONG_VERSION, meta: { ...LONG_META, made_for_kids: true } } });
  assert.equal(kids.first_comment, ""); // no comments on videos for kids
});

test("checkMeta keeps the YouTube fields and checks them", () => {
  const m = checkMeta({ titles: ["A"], captions: "captions_en.srt", lang: "en", publish_at: "2026-11-01T17:00", made_for_kids: false, topic: "Artificial Horizon" });
  assert.deepEqual([m.captions, m.lang, m.publish_at, m.made_for_kids, m.topic], ["captions_en.srt", "en", "2026-11-01T17:00", false, "Artificial Horizon"]);
  assert.throws(() => checkMeta({ captions: "../x.srt" }), /captions/);
  assert.throws(() => checkMeta({ lang: "english" }), /lang/);
  assert.throws(() => checkMeta({ publish_at: "Sonntag" }), /publish_at/);
  assert.throws(() => checkMeta({ made_for_kids: "no" }), /made_for_kids/);
});

test("chosenPatch: the studio's choice of title and title picture for the draft", () => {
  assert.deepEqual(chosenPatch({ ...LONG_META, chosen_title: 1, chosen_thumbnail: 1 }), { title: LONG_META.titles[1], cover_path: "P1/thumb-v1-1.jpg" });
  assert.deepEqual(chosenPatch({ titles: ["Only"], thumbnails: [{ key: "k" }] }), { title: "Only" }); // a picture that is only in R2 stays out
  assert.deepEqual(chosenPatch({}), {});
  // the chosen picture is not in the Social bucket (e.g. it failed): no other picture stands in for it
  assert.deepEqual(chosenPatch({ ...LONG_META, thumbnails: [LONG_META.thumbnails[0], { key: "studio/ah/v1/c.png" }], chosen_thumbnail: 1 }), { title: LONG_META.titles[0], cover_path: null });
  assert.equal(youtubeDraftRow({ accountId: "a", version: { ...LONG_VERSION, meta: { ...LONG_META, thumbnails: [LONG_META.thumbnails[0], { key: "x" }], chosen_thumbnail: 1 } } }).cover_path, null);
});

test("r2Plan: only what no waiting post needs leaves R2", () => {
  const items = [
    { id: "a", slug: "a", status: "review1", current_version: 2, social_post_id: "pa" },
    { id: "b", slug: "b", status: "approved", current_version: 1, social_post_id: "pb" },
    { id: "c", slug: "c", status: "dropped", current_version: 1, social_post_id: "pc" },
    { id: "d", slug: "d", status: "review1", current_version: 2, social_post_id: "pd" },
  ];
  const v = (id, item_id, version, key, extra = {}) => ({ id, item_id, version, source: { kind: "r2", key, bytes: 10 }, meta: {}, ...extra });
  const versions = [
    v("a1", "a", 1, "k/a1", { meta: { thumbnails: [{ key: "k/a1.jpg", bytes: 1 }] } }), v("a2", "a", 2, "k/a2"),
    v("b1", "b", 1, "k/b1"), v("c1", "c", 1, "k/c1"),
    v("d1", "d", 1, "k/d1"), v("d2", "d", 2, "k/d2"),
    { id: "x", item_id: "a", version: 1, source: { kind: "storage", path: "s" } },
  ];
  const posts = [
    { id: "pa", status: "draft", media: [{ path: "k/a2" }] },
    { id: "pb", status: "published", media: [{ path: "k/b1" }] },
    { id: "pc", status: "cancelled", media: [{ path: "k/c1" }] },
    { id: "pd", status: "approved", media: [{ path: "k/d1" }] }, // an approved post still points to the old file
  ];
  const plan = r2Plan({ items, versions, posts });
  assert.deepEqual(plan.map((x) => [x.id, x.why]), [["a1", "alte Fassung"], ["b1", "veröffentlicht"], ["c1", "storniert"]]);
  assert.deepEqual(plan[0].keys, ["k/a1", "k/a1.jpg"]);
  const after = r2Removed(versions[0], "2026-11-07");
  assert.equal(after.source.kind, "removed");
  assert.equal(after.meta.thumbnails[0].bytes, 0);
});

// ---------- reels play in the studio from R2 (13.11.2026, Supabase cached egress) ----------
test("reelToR2: the studio version points to R2, the bucket file stays for publishing", () => {
  assert.equal(reelKey("2026-11-24-night", 3), "studio/2026-11-24-night/v3/video.mp4");
  assert.deepEqual(reelToR2({ kind: "storage", path: "p/0.mp4", still: "p/0-still.jpg" }, "studio/x/v1/video.mp4", 41e6),
    { kind: "r2", key: "studio/x/v1/video.mp4", bytes: 41e6, social_path: "p/0.mp4", still: "p/0-still.jpg" });
  const pages = { kind: "storage", pages: ["a.jpg"] };
  assert.equal(reelToR2(pages, "k", 1), pages);                 // a carousel stays as it is
});

test("reelMoves: only current reels of posts still waiting, and only while the post uses that file", () => {
  const items = [
    { id: "a", slug: "a", status: "review1", current_version: 2, social_post_id: "pa" },
    { id: "b", slug: "b", status: "approved", current_version: 1, social_post_id: "pb" },
    { id: "c", slug: "c", status: "review1", current_version: 1, social_post_id: "pc" },   // published
    { id: "d", slug: "d", status: "dropped", current_version: 1, social_post_id: "pd" },
    { id: "e", slug: "e", status: "review1", current_version: 1, social_post_id: "pe" },   // the post has another file now
    { id: "f", slug: "f", status: "review1", current_version: 1, social_post_id: "pf" },   // already in R2
    { id: "g", slug: "g", status: "review1", current_version: 1, social_post_id: "pg" },   // carousel
  ];
  const st = (id, item_id, version, path) => ({ id, item_id, version, source: { kind: "storage", path } });
  const versions = [st("a1", "a", 1, "pa/old.mp4"), st("a2", "a", 2, "pa/0.mp4"), st("b1", "b", 1, "pb/0.mp4"), st("c1", "c", 1, "pc/0.mp4"),
    st("d1", "d", 1, "pd/0.mp4"), st("e1", "e", 1, "pe/0.mp4"), { id: "f1", item_id: "f", version: 1, source: { kind: "r2", key: "studio/f/v1/video.mp4" } },
    { id: "g1", item_id: "g", version: 1, source: { kind: "storage", pages: ["pg/0.jpg"] } }];
  const posts = [
    { id: "pa", status: "draft", media: [{ path: "pa/0.mp4" }] }, { id: "pb", status: "approved", media: [{ path: "pb/0.mp4" }] },
    { id: "pc", status: "published", media: [{ path: "pc/0.mp4" }] }, { id: "pd", status: "draft", media: [{ path: "pd/0.mp4" }] },
    { id: "pe", status: "draft", media: [{ path: "pe/1.mp4" }] }, { id: "pf", status: "draft", media: [] }, { id: "pg", status: "draft", media: [{ path: "pg/0.jpg" }] },
  ];
  const m = reelMoves({ items, versions, posts });
  assert.deepEqual(m.map((x) => [x.version.id, x.key]), [["a2", "studio/a/v2/video.mp4"], ["b1", "studio/b/v1/video.mp4"]]);
});

test("r2Plan keeps the R2 reel of a waiting post, removes it once published", () => {
  const items = [{ id: "a", slug: "a", status: "approved", current_version: 1, social_post_id: "pa" }];
  const versions = [{ id: "a1", item_id: "a", version: 1, source: { kind: "r2", key: "studio/a/v1/video.mp4", bytes: 41e6, social_path: "pa/0.mp4" }, meta: {} }];
  assert.deepEqual(r2Plan({ items, versions, posts: [{ id: "pa", status: "approved", media: [{ path: "pa/0.mp4" }] }] }), []);
  assert.deepEqual(r2Plan({ items, versions, posts: [{ id: "pa", status: "published", media: [{ path: "pa/0.mp4" }] }] }).map((x) => x.why), ["veröffentlicht"]);
});

test("sameFile: size, and the MD5 where the bucket's ETag is one", () => {
  const md5 = "0123456789abcdef0123456789abcdef";
  assert.equal(sameFile({ localBytes: 10, localMd5: md5 }, { size: 10, eTag: `"${md5}"` }), true);
  assert.equal(sameFile({ localBytes: 10, localMd5: md5 }, { size: 10, eTag: '"ffffffffffffffffffffffffffffffff"' }), false);
  assert.equal(sameFile({ localBytes: 10, localMd5: md5 }, { size: 10, eTag: '"abc-3"' }), true);   // multipart: the size decides
  assert.equal(sameFile({ localBytes: 10, localMd5: md5 }, { size: 11, eTag: `"${md5}"` }), false);
  assert.equal(sameFile({ localBytes: 10, localMd5: md5 }, { size: undefined }), false);
});

test("mediaWithR2: the draft's video notes its R2 copy; r2Plan keeps a copy a waiting post reads", () => {
  const media = [{ path: "p/0.mp4", type: "video/mp4", still: "p/s.jpg" }, { path: "p/1.jpg", type: "image/jpeg" }];
  assert.deepEqual(mediaWithR2(media, "p/0.mp4", "studio/a/v2/video.mp4"),
    [{ path: "p/0.mp4", type: "video/mp4", still: "p/s.jpg", r2: { key: "studio/a/v2/video.mp4", of: "p/0.mp4" } }, media[1]]);
  assert.deepEqual(mediaWithR2(media, "p/1.jpg", "k"), media);          // only a video
  const items = [{ id: "a", slug: "a", status: "review1", current_version: 2, social_post_id: "pa" }];
  const versions = [{ id: "a1", item_id: "a", version: 1, source: { kind: "r2", key: "studio/a/v1/video.mp4", bytes: 1 }, meta: {} }];
  // an approved post still reads the old copy: it stays although it is an old version
  assert.deepEqual(r2Plan({ items, versions, posts: [{ id: "pa", status: "approved", media: [{ path: "p/0.mp4", r2: { key: "studio/a/v1/video.mp4", of: "p/0.mp4" } }] }] }), []);
});

// ---------- hook tests B/C (14.12.2026) ----------
import { markerLine, reviewFile } from "../scripts/studio-lib.mjs";
test("versionFromPost carries the hooks B/C for the studio; markers on a hook say so", () => {
  const reel = { kind: "reel", caption: "c", media: [{ path: "p/a.mp4", type: "video/mp4", duration: 24 }],
    hook_variants: [{ label: "B", path: "p/b.mp4", type: "video/mp4", hook_seconds: 3.5, still: "p/b.jpg", width: 1080 }, { label: "C", path: "p/c.mp4", type: "video/mp4", hook_seconds: 2.8 }] };
  assert.deepEqual(versionFromPost(reel).meta.hooks, [{ label: "B", path: "p/b.mp4", hook_seconds: 3.5, still: "p/b.jpg" }, { label: "C", path: "p/c.mp4", hook_seconds: 2.8 }]);
  assert.equal("hooks" in versionFromPost({ ...reel, hook_variants: null }).meta, false);
  const m = { id: "m1", target: "medium", at: 1.2, scene_id: null, category: "picture", body: "Text zu klein", status: "open", variant: "B" };
  assert.match(markerLine(m), /^m1 {2}Hook B · 1\.2 s/);
  assert.doesNotMatch(markerLine({ ...m, variant: null }), /Hook/);
  const file = reviewFile({ id: "i", current_version: 1 }, [m, { ...m, id: "m2", variant: null }]);
  assert.equal(file.markers[0].variant, "B");
  assert.equal("variant" in file.markers[1], false);
});

test("idea pool: «pool» means no day; Christoph okays it once, Claude plans it without a second Ok", () => {
  const r = ideaRow({ channel: "leesidelab/instagram", day: "pool", title: "Ridge turn rule", pitch: "180° straight at the ridge" });
  assert.equal(r.day, null);
  assert.equal(r.slug.startsWith("pool-"), true);
  const items = [
    { id: "p1", channel: "leesidelab/instagram", format: "reel", status: "idea_ok", day: null, title: "B", created_at: "2026-12-26" },
    { id: "p2", channel: "leesidelab/instagram", format: "reel", status: "idea_ok", day: null, title: "A", created_at: "2026-12-25" },
    { id: "w1", channel: "leesidelab/instagram", format: "reel", status: "idea", day: null, title: "new, waits" },
    { id: "d1", channel: "leesidelab/instagram", format: "reel", status: "idea", day: "2027-01-18", title: "C" },
    { id: "x1", channel: "downwind/instagram", format: "reel", status: "idea_ok", day: null, title: "D" },
  ];
  assert.deepEqual(poolOf(items, "leesidelab/instagram").map((i) => i.id), ["p2", "p1"]);
  const o = ideasOverview(items);
  assert.deepEqual(o.waiting.map((i) => i.id), ["w1", "d1"]);
  assert.deepEqual(o.accepted, []);
  assert.equal(o.pool.length, 3);
  assert.deepEqual(planCheck(items[0], "2027-01-18", items).map((i) => i.id), ["d1"]);
  assert.deepEqual(planCheck(items[0], "2027-01-19", items), []);
  assert.throws(() => planCheck(items[3], "2027-01-19", items), /schon/);
  assert.throws(() => planCheck(items[2], "2027-01-19", items), /kein Ok/);
  assert.throws(() => planCheck(items[0], "18.1.", items), /YYYY/);
});
