import { test } from "node:test";
import assert from "node:assert/strict";
import { rulesHtml, section } from "../src/social/rules.js";
import { ruleRows } from "../scripts/social-rules.mjs";

test("rulesHtml escapes HTML and knows bold, code, headings", () => {
  assert.equal(rulesHtml("## A\n\n**x** <img src=1> `<b>`"), "<h4>A</h4><p><b>x</b> &lt;img src=1&gt; <code>&lt;b&gt;</code></p>");
});
test("bold may hold code", () => {
  assert.equal(rulesHtml("**a `b*` c** d"), "<p><b>a <code>b*</code> c</b> d</p>");
});
test("rulesHtml nests lists and keeps the numbering after a nested list", () => {
  assert.equal(rulesHtml("1. a\n   - b\n   - c\n2. d\n\ntext"), "<ol><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ol><p>text</p>");
});
test("rulesHtml draws a table", () => {
  assert.match(rulesHtml("| a | b |\n|---|---|\n| 1 | 2 |"), /<th>a<\/th><th>b<\/th><\/tr><tr><td>1<\/td><td>2<\/td>/);
});
test("section stops at the next heading of its level", () => {
  assert.equal(section("## A\nx\n### B\ny\n## C\nz", "A"), "x\n### B\ny");
  assert.equal(section("## A", "Z"), null);
});
test("ruleRows needs the short list", () => {
  const files = { "Abnahme-Regeln.md": "# T\n## Muss bei jedem Beitrag\n1. a\n## B\nb", "Hooks.md": "h" };
  assert.deepEqual(ruleRows((f) => files[f]).map((r) => [r.slug, r.body.length > 0]), [["kurz", true], ["hooks", true], ["alle", true]]);
  assert.throws(() => ruleRows(() => "x"), /fehlt/);
});
