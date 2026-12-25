import test from "node:test";
import assert from "node:assert/strict";
import { costSummary, monthKey, monthName, usd } from "../src/social/outreach.js";

test("money: small amounts stay readable", () => {
  assert.equal(usd(0), "0 USD");
  assert.equal(usd(0.0004), "< 0.001 USD");
  assert.equal(usd(0.0081), "0.008 USD");
  assert.equal(usd(0.0228), "0.02 USD");
  assert.equal(usd("2.314"), "2.31 USD");
});

test("costSummary: this and last month in Swiss time, share of the budget, the year", () => {
  const rows = [
    { month: "2026-10", calls: 90, suggestions: 80, usd: "2.5" },
    { month: "2026-09", calls: 40, suggestions: 35, usd: "1.1" },
    { month: "2025-12", calls: 5, suggestions: 5, usd: "0.2" },
  ];
  const s = costSummary(rows, "10.00", new Date("2026-10-21T08:00:00Z"));
  assert.equal(s.thisMonth.usd, 2.5);
  assert.equal(s.lastMonth.month, "2026-09");
  assert.equal(s.share, 0.25);
  assert.equal(Math.round(s.year * 100) / 100, 3.6);
  assert.deepEqual(s.months.map((m) => m.month), ["2026-10", "2026-09", "2025-12"]);
  // 31 Oct 23:30 UTC is already November in Zurich: nothing spent yet this month
  const n = costSummary(rows, 10, new Date("2026-10-31T23:30:00Z"));
  assert.equal(n.thisMonth.month, "2026-11");
  assert.equal(n.thisMonth.usd, 0);
  assert.equal(n.lastMonth.usd, 2.5);
  assert.equal(costSummary([], 0).share, 0);
  assert.equal(monthName("2026-03"), "März 2026");
  assert.equal(monthKey(new Date("2026-03-31T22:30:00Z")), "2026-04");
});
