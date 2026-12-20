import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCK_ROWS, inPipeline, afterNewVersion, afterReview, cellColor, christophsTurn, deadline, isLate, phaseOf, pipelineBlock } from "../src/studio/pipeline.js";

test("phaseOf: step, colour and whose turn", () => {
  assert.deepEqual([phaseOf(null).n, phaseOf(null).color, phaseOf(null).who], [1, "grey", "claude"]);
  assert.deepEqual([phaseOf("idea").n, phaseOf("idea").who], [1, "christoph"]);
  assert.deepEqual([phaseOf("idea_ok").color, phaseOf("draft").who], ["blue", "christoph"]);
  assert.deepEqual([phaseOf("draft_done").color, phaseOf("review1").color], ["orange", "orange"]);
  assert.deepEqual([phaseOf("work").color, phaseOf("review2").who], ["yellow", "christoph"]);
  assert.equal(phaseOf("approved").color, "green");
  assert.equal(christophsTurn("work"), false);
  assert.equal(christophsTurn("review2"), true);
});

test("deadlines count back from the air date; late only after the deadline", () => {
  assert.equal(deadline("2026-11-22", 1), "2026-11-01");
  assert.equal(deadline("2026-11-22", 4), "2026-11-19");
  assert.equal(deadline("2026-11-22", 5), null);
  assert.equal(isLate(null, "2026-11-22", "2026-11-01"), false);
  assert.equal(isLate(null, "2026-11-22", "2026-11-02"), true);
  assert.equal(isLate("review1", "2026-11-22", "2026-11-15"), false);
  assert.equal(isLate("review1", "2026-11-22", "2026-11-16"), true);
  assert.equal(isLate("approved", "2026-11-22", "2026-11-22"), false);
});

test("transitions after a review and after a new version", () => {
  assert.equal(afterReview("draft"), "draft_done");
  assert.equal(afterReview("review1"), "work");
  assert.equal(afterReview("review2"), "work");
  assert.equal(afterNewVersion("idea_ok"), "draft");
  assert.equal(afterNewVersion("draft_done"), "review1");
  assert.equal(afterNewVersion("review1"), "review1");
  assert.equal(afterNewVersion("work"), "review2");
  assert.equal(afterNewVersion("approved"), "review2");
});

test("pipelineBlock: only long videos, weakest item per day, weekly goal of 2", () => {
  const items = [
    { id: "a", channel: "leesidelab/youtube", format: "video_long", day: "2026-11-02", status: "approved" },
    { id: "b", channel: "leesidelab/youtube", format: "video_long", day: "2026-11-02", status: "draft" },
    { id: "s", channel: "leesidelab/youtube", format: "short", day: "2026-11-03", status: "review1" },
    { id: "c", channel: "leesidelab/youtube", format: "video_long", day: "2026-11-24", status: "idea" },
    { id: "d", channel: "leesidelab/youtube", format: "video_long", day: "2026-11-25", status: "dropped" },
  ];
  const [row] = pipelineBlock(items, "2026-11-02", "2026-10-28");
  assert.deepEqual([row.channel, row.perWeek, row.weeks.length], ["leesidelab/youtube", 2, 4]);
  const w1 = row.weeks[0];
  assert.deepEqual(w1.days[0].items.map((i) => i.id), ["a", "b"]);
  assert.equal(w1.days[0].phase.color, "blue");
  assert.equal(w1.days[0].late, true);            // draft was due 14 days before 2.11.
  assert.equal(w1.days[1].items.length, 0);       // the Short is not part of the Ablauf
  assert.equal(w1.days[1].late, false);           // a free day is never late
  assert.deepEqual([w1.count, w1.missing, w1.late], [2, 0, false]);
  const w2 = row.weeks[1];                        // 9.11.: no long video, idea deadline 19.10. passed
  assert.deepEqual([w2.count, w2.missing, w2.late], [0, 2, true]);
  const w4 = row.weeks[3];                        // 23.11.: one idea, deadline 2.11. not yet
  assert.deepEqual([w4.count, w4.missing, w4.late], [1, 1, false]);
});

test("pipelineBlock: YouTube is one row with episodes and Shorts, days fixed from 9.11.2026", () => {
  const yt = BLOCK_ROWS.filter((r) => r.channel === "leesidelab/youtube");
  assert.equal(yt.length, 1);
  const items = [
    { id: "s", channel: "leesidelab/youtube", format: "short", day: "2026-11-09", status: "review1" },
    { id: "l", channel: "leesidelab/youtube", format: "video_long", day: "2026-11-09", status: "review1" },
  ];
  const [row] = pipelineBlock(items, "2026-11-09", "2026-11-07", 1, yt);
  const w = row.weeks[0];
  assert.deepEqual([w.perWeek, w.count], [4, 2]);
  assert.deepEqual(w.days[0].items.map((i) => i.id).sort(), ["l", "s"]);
  assert.deepEqual(w.days.map((d) => d.off), [false, false, true, false, true, false, true]);
  assert.equal(inPipeline("leesidelab/youtube", "short"), false);
});

test("pipelineBlock: N/A on days with nothing on purpose", () => {
  const long = (id, day) => ({ id, channel: "leesidelab/youtube", format: "video_long", day, status: "idea" });
  const [row] = pipelineBlock([long("a", "2026-11-03"), long("b", "2026-11-06"), long("c", "2026-11-10")], "2026-11-02", "2026-10-28", 2);
  // week 1 has its 2: the free days are N/A; week 2 has fixed days (Tue, Sat): all others are N/A, the empty Saturday is a gap
  assert.deepEqual(row.weeks[0].days.map((d) => d.off), [true, false, true, true, false, true, true]);
  assert.deepEqual(row.weeks[1].days.map((d) => d.off), [true, false, true, true, true, false, true]);
  // a row with a standard week: every day has its slot, so nothing is N/A
  const [ig] = pipelineBlock([], "2026-11-02", "2026-10-28", 1, BLOCK_ROWS.filter((r) => r.channel === "leesidelab/instagram"));
  assert.equal(ig.weeks[0].days.some((d) => d.off), false);
});

test("pipelineBlock: two posts on a day, one entry each with its own phase, ordered by air time", () => {
  const short = (id, status, created_at) => ({ id, channel: "leesidelab/youtube", format: "short", day: "2026-11-02", status, created_at, social_post_id: `p-${id}` });
  const times = { "p-a": "2026-11-02T18:00:00Z", "p-b": "2026-11-02T16:00:00Z" };
  const items = [short("a", "review1", "2026-10-01"), short("b", "approved", "2026-10-02"), short("c", "work", "2026-09-01")];
  const [row] = pipelineBlock(items, "2026-11-02", "2026-10-30", 1, BLOCK_ROWS.filter((r) => r.channel === "leesidelab/youtube"), (i) => times[i.social_post_id] ?? null);
  const day = row.weeks[0].days[0];
  // b airs at 17:00, a at 19:00, c has no time: last
  assert.deepEqual(day.entries.map((e) => e.item.id), ["b", "a", "c"]);
  assert.deepEqual(day.entries.map((e) => [e.phase.n, e.phase.who]), [[5, null], [3, "christoph"], [4, "claude"]]);
  // Video is due 7 days ahead (late), Feinschliff 3 days ahead (still in time)
  assert.deepEqual(day.entries.map((e) => e.late), [false, true, false]);
  assert.equal(row.weeks[0].count, 3);
  // one post: one entry, the day as before
  const one = pipelineBlock([items[0]], "2026-11-02", "2026-10-30", 1, BLOCK_ROWS.filter((r) => r.channel === "leesidelab/youtube"))[0].weeks[0].days[0];
  assert.deepEqual([one.entries.length, one.phase.n], [1, 3]);
});

test("pipelineBlock: Zeitkacheln episodes 2 a week from 9.11.2026 on Tuesday and Saturday", () => {
  const long = (id, day) => ({ id, channel: "leesidelab/youtube", format: "video_long", day, status: "draft" });
  const [row] = pipelineBlock([long("a", "2026-11-04"), long("b", "2026-11-10")], "2026-11-02", "2026-10-30", 2);
  const [vorher, start] = row.weeks;
  assert.deepEqual([vorher.perWeek, vorher.count, start.perWeek, start.count, start.missing], [2, 1, 2, 1, 1]);
  assert.deepEqual(start.days.map((d) => d.off), [true, false, true, true, true, false, true]);
});

test("Airspace Unfolded has its own row in the Ablauf block: start Sunday 15.11., then video Fri and Shorts Tue, Thu, Sat, Sun", () => {
  const rows = BLOCK_ROWS.filter((r) => r.channel === "airspaceunfolded/youtube");
  assert.equal(rows.length, 1);
  const items = [
    { id: "u", channel: "airspaceunfolded/youtube", format: "video_long", status: "review1", day: "2026-11-15" },
    { id: "k", channel: "airspaceunfolded/youtube", format: "video_long", status: "review1", day: "2026-11-15" },
    { id: "a", channel: "airspaceunfolded/youtube", format: "video_long", status: "review1", day: "2026-11-20" },
  ];
  const [row] = pipelineBlock(items, "2026-11-09", "2026-11-13", 2, rows);
  assert.equal(row.weeks[0].perWeek, 2);
  assert.equal(row.weeks[0].count, 2);
  assert.equal(row.weeks[0].days[6].entries.length, 2);
  assert.equal(row.weeks[0].days[2].off, true);
  assert.equal(row.weeks[1].perWeek, 5);
  assert.equal(row.weeks[1].count, 1);
  assert.deepEqual(row.weeks[1].days.map((d) => d.off), [true, false, true, false, false, false, false]);
  assert.equal(row.weeks[1].late, false);
});

test("cellColor: a ready test reel is dark green, a ready story light green, an unfinished one keeps its step", () => {
  const reel = (title, status, format = "reel") => cellColor({ title, format }, phaseOf(status));
  assert.equal(reel("Test-Reel: Andermatt", "approved"), "trial");
  assert.equal(reel("Trial Reel: 180° or 90°?", "approved"), "trial");
  assert.equal(reel("Test-Reel: Andermatt", "work"), "yellow");
  assert.equal(reel("Go-around", "approved"), "green");
  assert.equal(reel("Test-Reel: Andermatt", "approved", "story"), "story");
  assert.equal(reel("Story", "work", "story"), "yellow");
  assert.equal(cellColor(undefined, phaseOf(null)), "grey");
});
