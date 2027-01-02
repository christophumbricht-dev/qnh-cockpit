// Downloads + pilots card on the Downwind overview (src/store/launch.js).
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { downloadsState, lastDownloadDay, launchRows } from "../src/store/launch.js";

const dl = { total: { downloads: 9 }, days: [
  { day: "2027-01-01", downloads: 6 }, { day: "2027-01-02", downloads: 3 }, { day: "2027-01-03", downloads: null },
] };
const pilots = { total: 12, days: [{ day: "2027-01-02", new: 2 }, { day: "2027-01-03", new: 1 }, { day: "2027-01-04", new: 0 }] };

describe("launchRows", () => {
  it("merges both lists by day, newest first", () => {
    assert.deepEqual(launchRows(dl, pilots), [
      { day: "2027-01-04", downloads: undefined, pilots: 0 },
      { day: "2027-01-03", downloads: null, pilots: 1 },
      { day: "2027-01-02", downloads: 3, pilots: 2 },
      { day: "2027-01-01", downloads: 6, pilots: undefined },
    ]);
  });
  it("works with only one side and cuts to n days", () => {
    assert.deepEqual(launchRows(null, pilots, 2).map((r) => r.day), ["2027-01-04", "2027-01-03"]);
    assert.equal(launchRows(dl, null).length, 3);
  });
});

describe("lastDownloadDay", () => {
  it("skips days whose report is not there yet", () => {
    assert.deepEqual(lastDownloadDay(dl), { day: "2027-01-02", downloads: 3 });
    assert.equal(lastDownloadDay({ days: [{ day: "2027-01-01", downloads: null }] }), null);
    assert.equal(lastDownloadDay(null), null);
  });
});

describe("downloadsState", () => {
  const B = "ch.umbricht.downwind";
  it("says what is missing", () => {
    assert.equal(downloadsState(null, B).tone, "muted");
    assert.equal(downloadsState({ configured: { asc: false }, apps: {} }, B).tone, "setup");
    assert.match(downloadsState({ configured: { asc: true, sales: false }, apps: {} }, B).text, /Vendor-Nummer/);
    assert.deepEqual(downloadsState({ configured: { asc: true, sales: true }, apps: { [B]: { downloads_error: "Downloads: 403" } } }, B), { tone: "error", text: "Downloads: 403" });
    assert.match(downloadsState({ configured: { asc: true, sales: true }, apps: { [B]: { errors: ["App Store Connect: keine App"] } } }, B).text, /keine App/);
  });
  it("shows the note when Apple has no report yet", () => {
    const note = { tone: "muted", text: "Apple hat noch keinen Verkaufsbericht." };
    assert.deepEqual(downloadsState({ configured: { asc: true, sales: true }, apps: { [B]: { downloads: { ...dl, note } } } }, B), note);
    assert.equal(downloadsState({ configured: { asc: true, sales: true }, apps: { [B]: { downloads: { ...dl, note: { tone: "error", text: "x" } } } } }, B).tone, "error");
  });
  it("is null when the numbers are there", () => {
    assert.equal(downloadsState({ configured: { asc: true, sales: true }, apps: { [B]: { downloads: dl } } }, B), null);
  });
});
