import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { jpegSize, packageHash, plan } from "../scripts/social-lib.mjs";

// minimal JPEG: SOI, APP0 (skipped), SOF0 with 1350 x 1080, EOI
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x05, 0x46, 0x04, 0x38, 0x01, 0x01, 0x11, 0x00, 0xff, 0xd9]);

test("jpegSize reads width and height from the SOF marker", () => {
  assert.deepEqual(jpegSize(jpeg), { width: 1080, height: 1350 });
  assert.equal(jpegSize(Buffer.from("not a jpeg")), null);
});

test("jpegSize works on a real package image", { skip: !existsSync("pakete") }, () => {
  const dir = readdirSync("pakete").find((d) => existsSync(`pakete/${d}/1.jpg`));
  const size = jpegSize(readFileSync(`pakete/${dir}/1.jpg`));
  assert.ok(size.width >= 320 && size.height >= 320);
});

test("packageHash changes when an image changes, not with file order", () => {
  const a = packageHash([["post.json", Buffer.from("{}")], ["1.jpg", Buffer.from("x")]]);
  assert.equal(a, packageHash([["1.jpg", Buffer.from("x")], ["post.json", Buffer.from("{}")]]));
  assert.notEqual(a, packageHash([["post.json", Buffer.from("{}")], ["1.jpg", Buffer.from("y")]]));
});

const NOW = new Date("2026-10-14T12:00:00Z");
const pkg = (folder, over = {}) => ({ folder, hash: "h1", account_id: "acc", caption: `text ${folder}`, suggested_time: "2026-10-20T16:00:00.000Z", ...over });
const post = (id, over = {}) => ({ id, status: "draft", account_id: "acc", caption: "", source: "package", updated_at: "t1", ...over });
const act = (rows) => Object.fromEntries(rows.map((r) => [r.folder, r.action]));

test("plan: new, unchanged, changed draft, deleted in the cockpit", () => {
  const markers = { b: { id: "p2", hash: "h1", updated_at: "t1" }, c: { id: "p3", hash: "old", updated_at: "t1" }, d: { id: "gone", hash: "h1" } };
  const rows = plan([pkg("a"), pkg("b"), pkg("c"), pkg("d")], markers, [post("p2"), post("p3")], NOW);
  assert.deepEqual(act(rows), { a: "new", b: "same", c: "update", d: "deleted" });
});

test("plan: never overwrites approved posts or drafts Christoph edited", () => {
  const markers = { a: { id: "p1", hash: "old", updated_at: "t1" }, b: { id: "p2", hash: "old", updated_at: "t1" } };
  const rows = plan([pkg("a"), pkg("b")], markers, [post("p1", { status: "approved" }), post("p2", { updated_at: "t2" })], NOW);
  assert.deepEqual(act(rows), { a: "locked", b: "conflict" });
});

test("plan: links packages imported by hand earlier, skips past times", () => {
  const rows = plan([pkg("a"), pkg("b", { suggested_time: "2026-10-10T16:00:00.000Z" }), pkg("c")],
    {}, [post("p9", { caption: "text a", status: "published" }), post("p8", { caption: "text c", source: "editor" })], NOW);
  assert.deepEqual(act(rows), { a: "link", b: "past", c: "new" });
  assert.equal(rows[0].post.id, "p9");
});

test("placeholder: replaced by a new post of the same account on the same Swiss day, never the post itself", async () => {
  const { isPlaceholder, replacedPlaceholders } = await import("../scripts/social-lib.mjs");
  const ph = { id: "ph", account_id: "ig", status: "draft", caption: "PLATZHALTER · Panel Puzzle 1", media: [], scheduled_at: "2026-11-08T17:00:00Z" };
  const other = { ...ph, id: "ph2", account_id: "yt" };
  const nextDay = { ...ph, id: "ph3", scheduled_at: "2026-11-08T23:30:00Z" };       // 00:30 Swiss time on the 9th
  const real = { id: "new", account_id: "ig", status: "draft", caption: "Oil pressure high …", media: [{ path: "x.mp4" }], scheduled_at: "2026-11-08T17:00:00Z" };
  assert.equal(isPlaceholder(ph), true);
  assert.equal(isPlaceholder(real), false);
  assert.equal(isPlaceholder({ ...ph, media: [{ path: "a" }] }), false);   // has media: a real post
  assert.deepEqual(replacedPlaceholders([ph, other, nextDay, real], real).map((p) => p.id), ["ph"]);
  assert.deepEqual(replacedPlaceholders([{ ...ph, status: "cancelled" }], real), []);
});

test("placeholder: with two slots a day only the one of the imported post goes (6.12.2026)", async () => {
  const { replacedPlaceholders } = await import("../scripts/social-lib.mjs");
  const at13 = { id: "p13", account_id: "ig", status: "draft", caption: "PLATZHALTER · Silvester", media: [], scheduled_at: "2026-12-31T12:00:00Z" };
  const at18 = { ...at13, id: "p18", caption: "PLATZHALTER · Warteschleife", scheduled_at: "2026-12-31T17:00:00Z" };
  const reel = (iso) => ({ id: "new", account_id: "ig", status: "draft", caption: "Real", media: [{ path: "x.mp4" }], scheduled_at: iso });
  assert.deepEqual(replacedPlaceholders([at13, at18], reel("2026-12-31T12:00:00Z")).map((p) => p.id), ["p13"]);
  assert.deepEqual(replacedPlaceholders([at13, at18], reel("2026-12-31T17:00:00Z")).map((p) => p.id), ["p18"]);
  assert.deepEqual(replacedPlaceholders([at13, at18], reel("2026-12-31T12:30:00Z")).map((p) => p.id), ["p13"]); // moved a little: nearest
  // re-import of the 13:00 reel after its placeholder is gone: the 18:00 one stays
  assert.deepEqual(replacedPlaceholders([{ ...at13, status: "cancelled" }, at18], reel("2026-12-31T12:00:00Z")), []);
  assert.deepEqual(replacedPlaceholders([at13], { ...reel("2026-12-31T12:00:00Z"), scheduled_at: null }), []);
});

// ---------- hook tests B/C (14.12.2026) ----------
import { hookVariant, oldFiles } from "../scripts/social-lib.mjs";

test("hookVariant: one hook_variants entry from the package video and its upload", () => {
  const v = { label: "B", hook_seconds: 3.5, type: "video/mp4" };
  assert.deepEqual(hookVariant(v, "p1/x-hook-b.mp4", { seconds: 24.2, width: 1080, height: 1920 }, "p1/x-still.jpg"),
    { label: "B", path: "p1/x-hook-b.mp4", type: "video/mp4", hook_seconds: 3.5, width: 1080, height: 1920, duration: 24.2, still: "p1/x-still.jpg" });
  assert.equal("still" in hookVariant(v, "p1/y.mp4"), false);
});

test("oldFiles: a re-import also removes the old hook videos and their stills", () => {
  const post = { media: [{ path: "a.mp4", still: "a.jpg" }], cover_path: "c.jpg", hook_variants: [{ label: "B", path: "b.mp4", still: "b.jpg" }, { label: "C", path: "c.mp4" }] };
  assert.deepEqual(oldFiles(post), ["a.mp4", "a.jpg", "c.jpg", "b.mp4", "b.jpg", "c.mp4"]);
  assert.deepEqual(oldFiles({ media: [{ path: "x.jpg" }], cover_path: null, hook_variants: null }), ["x.jpg"]);
});
