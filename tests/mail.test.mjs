// Reiter «E-Mail»: pure helpers (src/mail/logic.js).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TEMPLATES, firstName, personalize, pick, resultRows, sendBlocker } from "../src/mail/logic.js";

const list = [
  { id: "a", name: "Jürg ‚TWIN‘ Umbricht", email: "a@x.ch", iphone: true },
  { id: "b", name: "", email: "b@x.ch", iphone: false },
];

describe("mail", () => {
  it("personalizes like the server", () => {
    assert.equal(firstName("Jürg ‚TWIN‘ Umbricht"), "Jürg");
    assert.equal(personalize("Hallo {vorname}\nx", "Cédric Furer"), "Hallo Cédric\nx");
    assert.equal(personalize("Bonjour {vorname}\nx", ""), "Bonjour\nx");
  });
  it("quick selections", () => {
    assert.deepEqual([...pick(list, "all")], ["a", "b"]);
    assert.deepEqual([...pick(list, "iphone")], ["a"]);
    assert.equal(pick(list, "none").size, 0);
  });
  it("says why it cannot send yet", () => {
    assert.equal(sendBlocker({ subject: "", text: "t", sel: new Set(["a"]) }), "Betreff fehlt");
    assert.equal(sendBlocker({ subject: "s", text: " ", sel: new Set(["a"]) }), "Text fehlt");
    assert.equal(sendBlocker({ subject: "s", text: "t", sel: new Set() }), "Keine Empfänger gewählt");
    assert.equal(sendBlocker({ subject: "s", text: "t", sel: new Set(["a"]) }), null);
  });
  it("result rows carry names", () => {
    assert.deepEqual(resultRows(list, [{ id: "b", ok: false, error: "550" }]), [{ id: "b", ok: false, error: "550", name: "b@x.ch", email: "b@x.ch" }]);
  });
  it("templates have a subject on one line and use {vorname}", () => {
    for (const t of TEMPLATES) {
      assert.ok(t.subject && !/\n/.test(t.subject));
      assert.match(t.text, /\{vorname\}/);
      assert.doesNotMatch(t.text, / [–—-] /);   // no dashes as punctuation
    }
  });
});

it("links: [Text](url) as link in HTML, «Text: url» in plain text", async () => {
  const { htmlMail, plainLinks } = await import("../src/mail/logic.js");
  const t = "Hallo <du>\n[Downwind laden](https://apps.apple.com/ch/app/x?a=1&b=2) oder https://flydownwind.ch";
  assert.equal(plainLinks(t), "Hallo <du>\nDownwind laden: https://apps.apple.com/ch/app/x?a=1&b=2 oder https://flydownwind.ch");
  const h = htmlMail(t);
  assert.match(h, /Hallo &lt;du&gt;<br>/);
  assert.match(h, /<a href="https:\/\/apps\.apple\.com\/ch\/app\/x\?a=1&amp;b=2"[^>]*>Downwind laden<\/a>/);
  assert.match(h, /<a href="https:\/\/flydownwind\.ch"[^>]*>https:\/\/flydownwind\.ch<\/a>/);
  assert.doesNotMatch(htmlMail('[x](javascript:alert(1))'), /<a /);
});

it("upgradeDraft turns the bare App Store line of an old draft into the link", async () => {
  const { upgradeDraft, STORE_URL } = await import("../src/mail/logic.js");
  assert.equal(upgradeDraft(`Hallo\ngratis:\n${STORE_URL}\nSo`), `Hallo\ngratis:\n[Downwind im App Store laden](${STORE_URL})\nSo`);
  assert.match(upgradeDraft(`Bonjour\n${STORE_URL}`), /\[Télécharger Downwind sur l'App Store\]/);
  assert.equal(upgradeDraft(`siehe ${STORE_URL} hier`), `siehe ${STORE_URL} hier`);
  assert.equal(upgradeDraft(undefined), "");
});
