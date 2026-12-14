import test from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { parsePackage, readPackage } from "../src/social/package.js";

const ACCOUNTS = [
  { id: "acc-dw", app_id: "downwind", platform: "instagram", handle: "flydownwind" },
  { id: "acc-ss", app_id: "secondseat", platform: "instagram", handle: "secondseat.app" },
];
const POST = {
  account: "downwind/instagram", kind: "carousel", caption: "Fünf Dinge, die dein Flugbuch erledigt.", first_comment: "#ppl",
  alt: ["Startseite der App", "Flugbuch"], suggested_time: "2026-10-25T18:30", media: ["1.jpg", "2.jpg"],
};
const entries = (post = POST, extra = {}) => new Map([
  ["post.json", new File([JSON.stringify(post)], "post.json", { type: "application/json" })],
  ["1.jpg", new File([new Uint8Array(10)], "1.jpg", { type: "image/jpeg" })],
  ["2.jpg", new File([new Uint8Array(10)], "2.jpg", { type: "image/jpeg" })],
  ...Object.entries(extra),
]);

test("a valid package becomes the data for a draft", async () => {
  const p = await parsePackage(entries(), ACCOUNTS);
  assert.equal(p.account.id, "acc-dw");
  assert.equal(p.kind, "carousel");
  assert.equal(p.files.length, 2);
  assert.deepEqual(p.alt, ["Startseite der App", "Flugbuch"]);
  assert.equal(p.suggested_time, "2026-10-25T17:30:00.000Z"); // 18:30 Swiss time; summer time ended at 03:00 that day → UTC+1
  assert.ok(!("status" in p), "a package never carries a status – it is always a draft");
});

test("suggested_time with an explicit offset is kept", async () => {
  const p = await parsePackage(entries({ ...POST, suggested_time: "2026-11-02T08:00:00+01:00" }), ACCOUNTS);
  assert.equal(p.suggested_time, "2026-11-02T07:00:00.000Z");
});

test("clear German errors for broken packages", async () => {
  await assert.rejects(parsePackage(new Map(), ACCOUNTS), /post\.json/);
  await assert.rejects(parsePackage(entries({ ...POST, account: "unknown/instagram" }), ACCOUNTS), /Unbekanntes Konto.*downwind\/instagram/);
  await assert.rejects(parsePackage(entries({ ...POST, kind: "tiktok" }), ACCOUNTS), /Unbekannte Art/);
  await assert.rejects(parsePackage(entries({ ...POST, media: ["1.jpg", "missing.jpg"] }), ACCOUNTS), /missing\.jpg.*fehlt/);
  await assert.rejects(parsePackage(entries({ ...POST, media: ["notes.txt"] }, { "notes.txt": new File(["x"], "notes.txt") }), ACCOUNTS), /nur JPEG/);
  await assert.rejects(parsePackage(entries({ ...POST, suggested_time: "next friday" }), ACCOUNTS), /kein Datum/);
  const bad = new Map(entries()); bad.set("post.json", new File(["{nope"], "post.json"));
  await assert.rejects(parsePackage(bad, ACCOUNTS), /kein gültiges JSON/);
});

test("zip packages, also with a folder inside, and macOS junk is ignored", async () => {
  const zip = zipSync({
    "paket/post.json": strToU8(JSON.stringify({ ...POST, account: "secondseat/instagram", kind: "image", media: ["1.jpg"], alt: "Cockpit" })),
    "paket/1.jpg": new Uint8Array([0xff, 0xd8, 0xff]),
    "__MACOSX/paket/._1.jpg": new Uint8Array([1]),
  });
  const p = await readPackage([new File([zip], "paket.zip", { type: "application/zip" })], ACCOUNTS);
  assert.equal(p.account.id, "acc-ss");
  assert.equal(p.files[0].type, "image/jpeg");
  assert.deepEqual(p.alt, ["Cockpit"]);
});

test("files picked from a folder work like a zip", async () => {
  const files = [...entries().values()];
  const p = await readPackage(files, ACCOUNTS);
  assert.equal(p.files.length, 2);
});

test("todo: optional hand-work note, text or list of lines, max 2000 characters", async () => {
  assert.equal((await parsePackage(entries(), ACCOUNTS)).todo, "");
  assert.equal((await parsePackage(entries({ ...POST, todo: "Story am Vortag\nJürg markieren" }), ACCOUNTS)).todo, "Story am Vortag\nJürg markieren");
  assert.equal((await parsePackage(entries({ ...POST, todo: ["Story", "Standort"] }), ACCOUNTS)).todo, "Story\nStandort");
  await assert.rejects(parsePackage(entries({ ...POST, todo: "x".repeat(2001) }), ACCOUNTS), /todo/);
});

test("user_tags: per file, @ removed, default position bottom centre, index checked", async () => {
  const p = await parsePackage(entries({ ...POST, user_tags: [{ media: 2, username: "@exploring_the_skies" }, { username: "pilot.one", x: 0.2, y: 0.3 }] }), ACCOUNTS);
  assert.deepEqual(p.tags, [[{ username: "pilot.one", x: 0.2, y: 0.3 }], [{ username: "exploring_the_skies", x: 0.5, y: 0.9 }]]);
  assert.deepEqual((await parsePackage(entries(), ACCOUNTS)).tags, [[], []]);
  await assert.rejects(parsePackage(entries({ ...POST, user_tags: [{ media: 3, username: "x" }] }), ACCOUNTS), /user_tags/);
});

test("location: a saved place by name, or a Facebook Page ID with name", async () => {
  assert.equal((await parsePackage(entries(), ACCOUNTS)).location, null);
  assert.deepEqual((await parsePackage(entries({ ...POST, location: "Flugplatz Birrfeld" }), ACCOUNTS)).location, { name: "Flugplatz Birrfeld" });
  assert.deepEqual((await parsePackage(entries({ ...POST, location: { id: 112233445566, name: "Birrfeld" } }), ACCOUNTS)).location, { id: "112233445566", name: "Birrfeld" });
  await assert.rejects(parsePackage(entries({ ...POST, location: { id: "birrfeld" } }), ACCOUNTS), /Facebook-Seiten-ID/);
});

test("ai: true marks the post for Instagram's «KI-Info», default off", async () => {
  assert.equal((await parsePackage(entries(), ACCOUNTS)).ai, false);
  assert.equal((await parsePackage(entries({ ...POST, ai: true }), ACCOUNTS)).ai, true);
  assert.equal((await parsePackage(entries({ ...POST, ai: "yes" }), ACCOUNTS)).ai, false);
});

test("YouTube package: title for the video, longer than 100 characters is refused", async () => {
  const accounts = [...ACCOUNTS, { id: "acc-ly", app_id: "leesidelab", platform: "youtube", handle: "leesidelab" }];
  const yt = { account: "leesidelab/youtube", kind: "reel", title: " Föhn, part 1 ", caption: "Why is it warm?", media: ["v.mp4"] };
  const files = (post) => new Map([["post.json", new File([JSON.stringify(post)], "post.json")], ["v.mp4", new File([new Uint8Array(10)], "v.mp4", { type: "video/mp4" })]]);
  const p = await parsePackage(files(yt), accounts);
  assert.equal(p.account.id, "acc-ly");
  assert.equal(p.title, "Föhn, part 1");
  await assert.rejects(parsePackage(files({ ...yt, title: "x".repeat(101) }), accounts), /höchstens 100/);
});

test("import: PNG/WebP/HEIC get a clear 'save as JPEG' message; a missing file stops the package", async () => {
  const png = new Map([["post.json", new File([JSON.stringify({ ...POST, media: ["1.png"] })], "post.json")], ["1.png", new File([new Uint8Array(10)], "1.png")]]);
  await assert.rejects(parsePackage(png, ACCOUNTS), /nur JPEG – das Bild bitte als \.jpg speichern/);
  const missing = new Map([["post.json", new File([JSON.stringify({ ...POST, media: ["1.jpg", "3.jpg"] })], "post.json")], ["1.jpg", new File([new Uint8Array(10)], "1.jpg", { type: "image/jpeg" })]]);
  await assert.rejects(parsePackage(missing, ACCOUNTS), /3\.jpg.*fehlt im Paket/);
});

test("first_comment_reply: answer below the first comment, default after 4 hours", async () => {
  const none = await parsePackage(entries(), ACCOUNTS);
  assert.equal(none.first_comment_reply, "");
  assert.equal(none.first_comment_reply_after_hours, 4);
  const p = await parsePackage(entries({ ...POST, first_comment: "Warum 190 und nicht 183?", first_comment_reply: " Weil der Druck nicht linear abnimmt. ", first_comment_reply_after_hours: 3.5 }), ACCOUNTS);
  assert.equal(p.first_comment_reply, "Weil der Druck nicht linear abnimmt.");
  assert.equal(p.first_comment_reply_after_hours, 3.5);
  await assert.rejects(parsePackage(entries({ ...POST, first_comment: "", first_comment_reply: "Antwort" }), ACCOUNTS), /first_comment/);
  await assert.rejects(parsePackage(entries({ ...POST, first_comment_reply: "Antwort", first_comment_reply_after_hours: 0 }), ACCOUNTS), /0\.5 bis 72/);
  await assert.rejects(parsePackage(entries({ ...POST, first_comment_reply: "Antwort", first_comment_reply_after_hours: "bald" }), ACCOUNTS), /Stunden/);
  await assert.rejects(parsePackage(entries({ ...POST, first_comment_reply: "x".repeat(2201) }), ACCOUNTS), /2200/);
});

test("quiz: keywords and prepared answers from the package; incomplete quizzes are refused", async () => {
  const q = { ...POST, first_comment: "Why 190 hPa?", quiz_answer: "standard air, ISA", quiz_correct_replies: ["Spot on 👏", " Exactly 👌 "] };
  const p = await parsePackage(entries(q), ACCOUNTS);
  assert.deepEqual(p.quiz_answer, ["standard air", "ISA"]);
  assert.deepEqual(p.quiz_correct_replies, ["Spot on 👏", "Exactly 👌"]);
  assert.deepEqual((await parsePackage(entries(), ACCOUNTS)).quiz_answer, []);
  await assert.rejects(parsePackage(entries({ ...q, quiz_correct_replies: [] }), ACCOUNTS), /quiz_correct_replies/);
  await assert.rejects(parsePackage(entries({ ...q, first_comment: "" }), ACCOUNTS), /first_comment/);
  await assert.rejects(parsePackage(entries({ ...q, quiz_answer: ["x"] }), ACCOUNTS), /2 Zeichen/);
  await assert.rejects(parsePackage(entries({ ...q, quiz_correct_replies: ["y".repeat(301)] }), ACCOUNTS), /300/);
});

test("import switches: no to-do notes and no quiz stories for now", async () => {
  const { IMPORT, isQuizStory } = await import("../src/social/package.js");
  assert.deepEqual(IMPORT, { todo: false, quizStories: false });
  assert.equal(isQuizStory("2026-11-12-quiz-rating-q", "story"), true);
  assert.equal(isQuizStory("2026-10-21-leeside-nebel-quiz-a", "story"), true);
  assert.equal(isQuizStory("2026-11-12-quiz-rating-q", "reel"), false);
  assert.equal(isQuizStory("2026-11-04-leeside-qnh-2", "story"), false);
});

test("YouTube package «made_for_kids»: only on YouTube, true/false, no comments", async () => {
  const accounts = [...ACCOUNTS, { id: "acc-wh", app_id: "wolkenhof", platform: "youtube", handle: "wolkenhof" }];
  const yt = { account: "wolkenhof/youtube", kind: "reel", title: "Gegen den Wind", caption: "Lumi lernt, warum Flugzeuge gegen den Wind starten.", media: ["v.mp4"], made_for_kids: true };
  const files = (post) => new Map([["post.json", new File([JSON.stringify(post)], "post.json")], ["v.mp4", new File([new Uint8Array(10)], "v.mp4", { type: "video/mp4" })]]);
  assert.equal((await parsePackage(files(yt), accounts)).made_for_kids, true);
  assert.equal((await parsePackage(files({ ...yt, made_for_kids: undefined }), accounts)).made_for_kids, false);
  await assert.rejects(parsePackage(files({ ...yt, made_for_kids: "ja" }), accounts), /true oder false/);
  await assert.rejects(parsePackage(files({ ...yt, first_comment: "Hallo" }), accounts), /keine Kommentare/);
  await assert.rejects(parsePackage(entries({ ...POST, made_for_kids: true }), ACCOUNTS), /nur bei YouTube/);
});

// ---------- hook tests B/C (14.12.2026) ----------
const REEL = { account: "leesidelab/instagram", kind: "reel", caption: "Carb ice at +15 °C?", media: ["reel.mp4"] };
const LEESIDE = [...ACCOUNTS, { id: "acc-li", app_id: "leesidelab", platform: "instagram", handle: "leesidelab" }, { id: "acc-ly", app_id: "leesidelab", platform: "youtube", handle: "zeitkacheln" }];
const vid = (name) => [name, new File([new Uint8Array(20)], name, { type: "video/mp4" })];
const reelEntries = (post) => new Map([
  ["post.json", new File([JSON.stringify(post)], "post.json", { type: "application/json" })], vid("reel.mp4"), vid("hook-b.mp4"), vid("hook-c.mp4"),
]);

test("variants: B and C with their file and hook length", async () => {
  const p = await parsePackage(reelEntries({ ...REEL, variants: [{ label: "B", file: "hook-b.mp4", hook_seconds: 3.5 }, { label: "c", file: "hook-c.mp4", hook_seconds: "2.75" }] }), LEESIDE);
  assert.deepEqual(p.variants.map((v) => [v.label, v.file.name, v.hook_seconds]), [["B", "hook-b.mp4", 3.5], ["C", "hook-c.mp4", 2.75]]);
  assert.equal(p.files.length, 1, "the hooks are not part of the reel's media");
});

test("a package without variants is unchanged", async () => {
  const p = await parsePackage(reelEntries(REEL), LEESIDE);
  assert.deepEqual(p.variants, []);
  const q = await parsePackage(reelEntries({ ...REEL, variants: [] }), LEESIDE);
  assert.deepEqual(q.variants, []);
});

test("variants: clear German errors", async () => {
  const bad = (variants, over = {}) => parsePackage(reelEntries({ ...REEL, ...over, variants }), LEESIDE);
  await assert.rejects(bad({ label: "B" }), /Liste/);
  await assert.rejects(bad([{ label: "C", file: "hook-c.mp4", hook_seconds: 3 }]), /zuerst B/);
  await assert.rejects(bad([{ label: "B", file: "missing.mp4", hook_seconds: 3 }]), /missing\.mp4.*fehlt/);
  await assert.rejects(bad([{ label: "B", file: "hook-b.mp4" }]), /hook_seconds/);
  await assert.rejects(bad([{ label: "B", file: "hook-b.mp4", hook_seconds: 40 }]), /hook_seconds/);
  await assert.rejects(bad([{ label: "B", file: "reel.mp4", hook_seconds: 3 }]), /dieselbe Datei/);
  const three = [{ label: "B", file: "hook-b.mp4", hook_seconds: 3 }, { label: "C", file: "hook-c.mp4", hook_seconds: 3 }, { label: "D", file: "hook-c.mp4", hook_seconds: 3 }];
  await assert.rejects(bad(three), /höchstens 2/);
  await assert.rejects(bad([{ label: "B", file: "hook-b.mp4", hook_seconds: 3 }], { account: "leesidelab/youtube" }), /nur bei Instagram-Reels/);
  await assert.rejects(bad([{ label: "B", file: "hook-b.mp4", hook_seconds: 3 }], { kind: "story" }), /nur bei Instagram-Reels/);
});
