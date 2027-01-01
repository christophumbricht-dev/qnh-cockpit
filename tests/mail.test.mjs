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
