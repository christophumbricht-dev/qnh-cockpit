// «Heute»: everything that needs Christoph, in three lanes. Pure (tests/today.test.mjs); the items are
// collected in main.js from the apps, store, social, roadmap and finance.
//   item: { key, lane: "now" | "today" | "week", tone: "alert" | "info", title, sub?, where?, app?, scope?, href?, date?, actions? }
import { daysBetween } from "./finance/calc.js";

export const LANES = [
  ["now", "Jetzt", "Überfällig oder kaputt – zuerst"],
  ["today", "Heute", "Heute erledigen"],
  ["week", "Diese Woche", "Kommt in den nächsten Tagen"],
];

// a due date → lane: overdue now, due today (or within `todayDays`) today, within 7 days this week, later not shown
export function laneForDate(date, today, { todayDays = 0, weekDays = 7 } = {}) {
  if (!date) return null;
  const d = daysBetween(today, date);
  if (d < 0) return "now";
  if (d <= todayDays) return "today";
  if (d <= weekDays) return "week";
  return null;
}

// ISO calendar week of a YYYY-MM-DD day (Monday starts the week; week 1 holds the first Thursday)
export function isoWeek(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7)); // Thursday of this week
  const jan4 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round((d - jan4) / 864e5 / 7 - 0.5 + ((jan4.getUTCDay() + 6) % 7) / 7);
}

export function dueLabel(date, today) {
  if (!date) return "";
  const d = daysBetween(today, date);
  if (d < -1) return `seit ${-d} Tagen überfällig`;
  if (d === -1) return "seit gestern überfällig";
  if (d === 0) return "heute";
  if (d === 1) return "morgen";
  return new Date(`${date}T12:00:00`).toLocaleDateString("de-CH", { weekday: "long", day: "numeric", month: "numeric" });
}

// lanes in order; inside a lane: alerts first, then by date, then by title; duplicates (same key) once
export function buildAgenda(items) {
  const lanes = Object.fromEntries(LANES.map(([k]) => [k, []]));
  const seen = new Set();
  for (const it of items) {
    if (!it || !lanes[it.lane] || seen.has(it.key)) continue;
    seen.add(it.key);
    lanes[it.lane].push(it);
  }
  for (const list of Object.values(lanes)) {
    list.sort((a, b) => (a.tone === "alert" ? 0 : 1) - (b.tone === "alert" ? 0 : 1)
      || (a.date ?? "9999").localeCompare(b.date ?? "9999") || String(a.title).localeCompare(String(b.title), "de"));
  }
  return lanes;
}

// «Für dich» shows only what cannot wait for the next briefing (Christoph 21.12.2026: «nur wenn die Beiträge genau jetzt
// approved werden müssen, weil sie heute rausgehen»). The whole list stays on the Leitstand and in the two briefings.
export const urgentOnly = (lanes) => LANES.flatMap(([k]) => lanes[k]).filter((i) => i.urgent);

// a draft of today: does it need Christoph now? Not while Claude still works on it, not on another day
const CLAUDES_TURN = ["idea_ok", "draft_done", "work"];
export const urgentDraft = (day, today, studioStatus = null) => day === today && !CLAUDES_TURN.includes(studioStatus);

// the briefing card is big around the two briefings (05 to 09 and 19 to 23), a quiet line the rest of the day
export const briefingTime = (hour) => (hour >= 5 && hour < 9) || (hour >= 19 && hour < 23);

// how many things need Christoph today (now + today; «Diese Woche» is a look ahead)
export const needsYou = (lanes) => lanes.now.length + lanes.today.length;
