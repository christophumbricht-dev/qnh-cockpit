// egress 19.12.2026: the studio list loads only a part of studio_versions.meta (lightVersion), keepMeta after a reload
import { test } from "node:test";
import assert from "node:assert/strict";
import { LIST_META, keepMeta, lightVersion } from "../src/studio/logic.js";

test("a light row becomes a version with a partial meta", () => {
  const v = lightVersion({ id: "a", hash: "h", m_titles: ["T"], m_chosen_title: null, m_thumbnails: [{ key: "k", bytes: 5 }], m_chosen_thumbnail: null, m_hooks: null });
  assert.deepEqual(v, { id: "a", hash: "h", meta: { titles: ["T"], thumbnails: [{ key: "k", bytes: 5 }] }, metaFull: false });
  assert.deepEqual(LIST_META, ["titles", "chosen_title", "thumbnails", "chosen_thumbnail", "hooks", "panel"]);
});

test("a whole row passes unchanged", () => {
  const row = { id: "a", meta: { caption: "x" } };
  assert.equal(lightVersion(row), row);
});

test("keepMeta: big keys stay, list keys come fresh, a new cut starts over", () => {
  const before = [{ id: "a", hash: "h", metaFull: true, meta: { caption: "C", assumptions: ["A"], titles: ["old"], hooks: [{ label: "B" }] } },
    { id: "b", hash: "h1", metaFull: true, meta: { caption: "old cut" } }];
  const now = [{ id: "a", hash: "h", metaFull: false, meta: { titles: ["new"] } },
    { id: "b", hash: "h2", metaFull: false, meta: {} },
    { id: "c", hash: "h", metaFull: false, meta: {} }];
  const [a, b, c] = keepMeta(now, before);
  assert.deepEqual(a, { id: "a", hash: "h", metaFull: true, meta: { caption: "C", assumptions: ["A"], titles: ["new"] } });   // hooks gone in the list = gone
  assert.equal(b.metaFull, false);
  assert.equal(c.metaFull, false);
});
