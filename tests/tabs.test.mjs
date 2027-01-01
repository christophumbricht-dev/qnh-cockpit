import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { groupOf, groupTabs, groupTarget } from "../src/tabs.js";

describe("standard tab groups", () => {
  const downwind = ["overview", "trend", "feedback", "errors", "beta", "verify", "reports", "mail", "store", "roadmap"];
  it("Downwind: ten tabs become five groups in a fixed order", () => {
    const g = groupTabs(downwind);
    assert.deepEqual(g.map((x) => x.id), ["overview", "inbox", "mail", "store", "roadmap"]);
    assert.deepEqual(g[1].tabs, ["feedback", "errors", "reports", "verify"]);
    assert.deepEqual(g[3].tabs, ["store", "beta"]);
  });
  it("a project page shows only what it has; unknown tabs stay before the roadmap", () => {
    assert.deepEqual(groupTabs(["overview", "roadmap"]).map((x) => x.id), ["overview", "roadmap"]);
    assert.deepEqual(groupTabs(["overview", "extra", "roadmap"]).map((x) => x.id), ["overview", "extra", "roadmap"]);
  });
  it("a click on a group keeps the open tab, else goes to the first with a count", () => {
    const inbox = groupTabs(downwind)[1];
    assert.equal(groupTarget(inbox, "overview", (t) => (t === "reports" ? 2 : 0)), "reports");
    assert.equal(groupTarget(inbox, "errors", () => 0), "errors");
    assert.equal(groupTarget(inbox, "overview"), "feedback");
    assert.equal(groupOf(groupTabs(downwind), "beta").id, "store");
  });
});
