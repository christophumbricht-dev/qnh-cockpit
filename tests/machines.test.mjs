import test from "node:test";
import assert from "node:assert/strict";
import { chf, hourEnergy, lastDays, status, summarize, watts } from "../src/finance/machines.js";
import { parseNvidia, parseTasklist, sample, uploadDue } from "../scripts/machine-lib.mjs";

const gaming = { id: "gaming", idle_w: 45, cpu_w: 65, gpu_w: 145 };
const laptop = { id: "laptop", idle_w: 10, cpu_w: 20, gpu_w: 40 };

test("watts: rest + share of full CPU + GPU; a measured GPU draw replaces the GPU estimate", () => {
  assert.equal(watts(gaming, { cpu: 0, gpu: 0 }), 45);
  assert.equal(watts(gaming, { cpu: 100, gpu: 100 }), 45 + 65 + 145);
  assert.equal(watts(gaming, { cpu: 50, gpu: 100, gpu_watts: 120 }), 45 + 32.5 + 120);
  assert.equal(watts(laptop, { cpu: null, gpu: null }), 10);
});

test("hourEnergy: 12 samples = 1 h on; battery samples draw nothing from the wall", () => {
  const e = hourEnergy(gaming, { n: 12, n_battery: 0, n_busy: 6, cpu: 0, gpu: 0, gpu_watts: 21 });
  assert.equal(e.on, 1);
  assert.equal(e.busy, 0.5);
  assert.ok(Math.abs(e.kwh - 0.066) < 1e-9);
  const b = hourEnergy(laptop, { n: 12, n_battery: 6, n_busy: 0, cpu: 0, gpu: 0, gpu_watts: null });
  assert.equal(b.on, 1);
  assert.ok(Math.abs(b.kwh - 0.005) < 1e-9);
  // more than 12 samples in an hour (clock change, re-runs) never counts more than one hour
  assert.equal(hourEnergy(laptop, { n: 30, n_battery: 0, n_busy: 30, cpu: 0 }).on, 1);
});

test("summarize: only this machine and the period, grouped by Swiss day", () => {
  const hours = [
    { machine: "gaming", hour: "2026-10-24T21:00:00+00:00", n: 12, n_battery: 0, n_busy: 12, cpu: 0, gpu: 0, gpu_watts: 155 },
    { machine: "gaming", hour: "2026-10-24T22:00:00+00:00", n: 12, n_battery: 0, n_busy: 0, cpu: 0, gpu: 0, gpu_watts: 55 },  // 00:00 Swiss time = next day
    { machine: "laptop", hour: "2026-10-24T22:00:00+00:00", n: 12, n_battery: 0, n_busy: 12, cpu: 100 },
    { machine: "gaming", hour: "2026-10-01T10:00:00+00:00", n: 12, n_battery: 0, n_busy: 12, cpu: 100 },                      // before the period
  ];
  const s = summarize(gaming, hours, "2026-10-20T00:00:00.000Z");
  assert.equal(s.on, 2);
  assert.equal(s.busy, 1);
  assert.equal(s.share, 0.5);
  assert.ok(Math.abs(s.kwh - 0.3) < 1e-9);
  assert.deepEqual(s.days.map((d) => d.day), ["2026-10-24", "2026-10-25"]);
});

test("chf: none without a price", () => {
  assert.equal(chf(10, null), null);
  assert.ok(Math.abs(chf(10, 0.29) - 2.9) < 1e-9);
});

test("status: on when the newest sample is at most 15 minutes old", () => {
  const now = Date.parse("2026-10-25T08:00:00Z");
  assert.equal(status(null, now).online, false);
  assert.equal(status({ at: "2026-10-25T07:50:00Z" }, now).online, true);
  assert.equal(status({ at: "2026-10-25T07:40:00Z" }, now).online, false);
});

test("lastDays fills missing days with zeros, oldest first", () => {
  const out = lastDays([{ day: "2026-10-24", on: 5, busy: 2, kwh: 1 }], 3, "2026-10-25");
  assert.deepEqual(out.map((d) => [d.day, d.busy]), [["2026-10-23", 0], ["2026-10-24", 2], ["2026-10-25", 0]]);
});

test("parseTasklist keeps only heavy programs, once each", () => {
  const t = '"System Idle Process","0","Services","0","8 K"\r\n"blender.exe","4120","Console","1","2.100.000 K"\r\n"python.exe","1","Console","1","1 K"\r\n"pythonw.exe","2","Console","1","1 K"\r\n"Claude.exe","9","Console","1","1 K"';
  assert.deepEqual(parseTasklist(t), ["blender", "python"]);
});

test("parseNvidia reads load and watts, tolerates N/A", () => {
  assert.deepEqual(parseNvidia("19, 21.46\n"), { gpu: 19, gpu_watts: 21.46 });
  assert.deepEqual(parseNvidia("3, [N/A]"), { gpu: 3, gpu_watts: null });
  assert.deepEqual(parseNvidia(""), { gpu: null, gpu_watts: null });
});

test("sample rounds the time down to the 5-minute slot and clamps values", () => {
  const s = sample({ machine: "gaming", now: new Date("2026-10-25T07:53:41Z"), cpu: 104, ram: 48.26, disk_free_gb: 345.678, jobs: ["ffmpeg"] });
  assert.equal(s.at, "2026-10-25T07:50:00.000Z");
  assert.equal(s.cpu, 100);
  assert.equal(s.ram, 48.3);
  assert.equal(s.disk_free_gb, 345.7);
  assert.equal(s.on_battery, false);
});

test("uploadDue once the oldest waiting sample is about an hour old", () => {
  const now = Date.parse("2026-10-25T08:00:00Z");
  assert.equal(uploadDue([], now), false);
  assert.equal(uploadDue([{ at: "2026-10-25T07:30:00Z" }], now), false);
  assert.equal(uploadDue([{ at: "2026-10-25T07:00:00Z" }], now), true);
});

test("ntWindows reads windows with an optional start date and refuses nonsense", async () => {
  const { ntWindows } = await import("../src/finance/machines.js");
  assert.deepEqual(ntWindows("22:00-06:00, 12:30-17:00 ab 1.1.2027"), [
    { from: 1320, to: 360, since: null }, { from: 750, to: 1020, since: "2027-01-01" }]);
  assert.deepEqual(ntWindows(""), []);
  assert.throws(() => ntWindows("abends"), /nicht lesbar/);
  assert.throws(() => ntWindows("25:00-06:00"), /nicht lesbar/);
});

test("ntShare: Swiss local time, across midnight, half hours, window only from its date", async () => {
  const { ntShare, ntWindows } = await import("../src/finance/machines.js");
  const w = ntWindows("22:00-06:00, 12:30-17:00 ab 1.1.2027");
  assert.equal(ntShare("2026-10-26T22:00:00Z", w), 1);      // 23:00 Swiss (winter time)
  assert.equal(ntShare("2026-10-26T05:00:00Z", w), 0);      // 06:00 Swiss: high tariff
  assert.equal(ntShare("2026-10-26T04:00:00Z", w), 1);      // 05:00 Swiss
  assert.equal(ntShare("2026-10-26T11:00:00Z", w), 0);      // 12:00 Swiss, afternoon window not yet in 2026
  assert.equal(ntShare("2027-01-04T11:00:00Z", w), 0.5);    // 12:00-13:00 Swiss, low from 12:30
  assert.equal(ntShare("2027-07-05T14:00:00Z", w), 1);      // 16:00 Swiss summer time
});

test("cost: each hour at its tariff; null without a price", async () => {
  const { cost, ntWindows } = await import("../src/finance/machines.js");
  const hours = [
    { machine: "gaming", hour: "2026-10-26T22:00:00Z", n: 12, n_battery: 0, n_busy: 0, cpu: 0, gpu: 0, gpu_watts: 55 },   // 0.1 kWh, night
    { machine: "gaming", hour: "2026-10-26T08:00:00Z", n: 12, n_battery: 0, n_busy: 0, cpu: 0, gpu: 0, gpu_watts: 55 },   // 0.1 kWh, day
  ];
  const p = { ht: 0.3, nt: 0.2, windows: ntWindows("22:00-06:00") };
  assert.ok(Math.abs(cost(gaming, hours, "2026-10-01T00:00:00Z", p) - 0.05) < 1e-9);
  assert.ok(Math.abs(cost(gaming, hours, "2026-10-01T00:00:00Z", { ht: 0.3, nt: null, windows: [] }) - 0.06) < 1e-9);
  assert.equal(cost(gaming, hours, "2026-10-01T00:00:00Z", null), null);
});

test("months: kWh per Swiss month, empty months included, oldest first", async () => {
  const M = await import("../src/finance/machines.js");
  const m = { id: "pc", idle_w: 100, cpu_w: 0, gpu_w: 0 };
  const hours = [
    { machine: "pc", hour: "2026-11-30T22:00:00Z", n: 12, n_busy: 0, cpu: 0, gpu: 0 },   // 23:00 Zurich, November
    { machine: "pc", hour: "2026-11-30T23:00:00Z", n: 12, n_busy: 0, cpu: 0, gpu: 0 },   // 00:00 Zurich, December
    { machine: "lap", hour: "2026-12-05T10:00:00Z", n: 12, n_busy: 0, cpu: 0, gpu: 0 },
  ];
  const r = M.months(m, hours, 3, "2026-12-29", { ht: 0.3, nt: null, windows: [] });
  assert.deepEqual(r.map((x) => x.month), ["2026-10", "2026-11", "2026-12"]);
  assert.equal(r[0].kwh, 0);
  assert.ok(Math.abs(r[1].kwh - 0.1) < 1e-9 && Math.abs(r[2].kwh - 0.1) < 1e-9);
  assert.ok(Math.abs(r[2].chf - 0.03) < 1e-9);
  assert.equal(M.months(m, hours, 1, "2026-12-29", null)[0].chf, null);
  assert.equal(M.monthsStart(6, "2026-12-29"), "2026-07-01");
  assert.equal(M.monthsStart(14, "2027-01-05"), "2025-12-01");
});
