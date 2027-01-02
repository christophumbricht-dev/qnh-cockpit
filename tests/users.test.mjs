import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { USERS_LIVE, activeWithin, nextSort, platformCounts, sortUsers } from "../src/users/logic.js";
import { TAB_GROUPS } from "../src/tabs.js";

const rows = [
  { id: "a", name: "Anna", platform: "iphone", created_at: "2026-12-20T10:00:00Z", last_active: "2027-01-02T07:00:00Z", flights: 2, hours: 2, last_flight: "2027-01-01T11:00:00Z", aircraft: 2, clubs: 1, wingmen: 1 },
  { id: "b", name: "Bruno", platform: "android", created_at: "2026-12-21T10:00:00Z", last_active: "2026-12-23T10:00:00Z", flights: 0, hours: 0, last_flight: null, aircraft: 0, clubs: 0, wingmen: 1 },
  { id: "c", name: "Ändu", platform: "unbekannt", created_at: "2026-12-22T10:00:00Z", last_active: null, flights: 5, hours: 7.5, last_flight: "2026-12-30T11:00:00Z", aircraft: 1, clubs: 0, wingmen: 0 },
];

describe("users overview", () => {
  it("stays off until the privacy text is online", () => {
    assert.equal(USERS_LIVE, false);
    assert.ok(TAB_GROUPS.find((g) => g.id === "overview").tabs.includes("users"));
  });
  it("sorts by any column, empty values last", () => {
    assert.deepEqual(sortUsers(rows, "flights").map((r) => r.id), ["c", "a", "b"]);
    assert.deepEqual(sortUsers(rows, "flights", "asc").map((r) => r.id), ["b", "a", "c"]);
    assert.deepEqual(sortUsers(rows, "name").map((r) => r.id), ["c", "a", "b"]);   // «Ändu» sorts like Andu (de-CH)
    assert.deepEqual(sortUsers(rows, "last_active").map((r) => r.id), ["a", "b", "c"]);
    assert.deepEqual(sortUsers(rows, "last_flight", "asc").map((r) => r.id), ["c", "a", "b"]);
  });
  it("toggles direction on the same column, starts numbers high and names at A", () => {
    assert.deepEqual(nextSort({ key: "flights", dir: "desc" }, "flights"), { key: "flights", dir: "asc" });
    assert.deepEqual(nextSort({ key: "flights", dir: "desc" }, "name"), { key: "name", dir: "asc" });
    assert.deepEqual(nextSort({ key: "name", dir: "asc" }, "hours"), { key: "hours", dir: "desc" });
  });
  it("counts active pilots and devices", () => {
    const now = Date.parse("2027-01-02T10:00:00Z");
    assert.equal(activeWithin(rows, 7, now), 1);
    assert.equal(activeWithin(rows, 30, now), 2);
    assert.deepEqual(platformCounts(rows), { iphone: 1, android: 1, beide: 0, unbekannt: 1 });
  });
});
