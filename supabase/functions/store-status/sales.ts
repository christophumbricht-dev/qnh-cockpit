// App Store downloads from the Sales and Trends reports of App Store Connect (read-only).
//
// GET /v1/salesReports (SALES, SUMMARY, version 1_0) answers a gzip'ed tab-separated file per day or month.
// Apple's days are US Pacific days; a day's report appears about one day later. A day without any sales
// answers 404 as well, so a 404 counts as 0 once the day is more than two days old and as "pending" before.
// Whole months at least a week old are read as one MONTHLY report, the rest day by day: that keeps the
// number of calls small (at most about 40) however long the app has been in the store.
//
// Needs the vendor number (App Store Connect → Payments and Financial Reports, top left) and a key
// with the role Sales, Finance or Admin. A key with only App Manager gets 403.

import type { Deps } from "./status.ts";

const ASC = "https://api.appstoreconnect.apple.com";
const DAY = 864e5;

// Product Type Identifier → kind (https://developer.apple.com/help/app-store-connect/reference/product-type-identifiers)
const FIRST = new Set(["1", "1F", "1T", "1E", "1EP", "1EU", "F1"]);
const REDOWNLOAD = new Set(["3", "3F", "3T", "F3"]);
const UPDATE = new Set(["7", "7F", "7T", "F7"]);

export type Units = { downloads: number; redownloads: number; updates: number };
const zero = (): Units => ({ downloads: 0, redownloads: 0, updates: 0 });

// One report file → units of the app with this Apple ID (all countries together).
export function parseReport(tsv: string, appleId: string): Units {
  const out = zero();
  const lines = tsv.split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return out;
  const head = lines[0].split("\t").map((h) => h.trim());
  const col = (name: string) => head.indexOf(name);
  const iId = col("Apple Identifier"), iUnits = col("Units"), iType = col("Product Type Identifier");
  if (iId < 0 || iUnits < 0 || iType < 0) throw new Error("Verkaufsbericht: unbekanntes Format");
  for (const line of lines.slice(1)) {
    const c = line.split("\t");
    if (c[iId]?.trim() !== appleId) continue;
    const units = Number(c[iUnits]) || 0;
    const type = c[iType]?.trim() ?? "";
    if (FIRST.has(type)) out.downloads += units;
    else if (REDOWNLOAD.has(type)) out.redownloads += units;
    else if (UPDATE.has(type)) out.updates += units;
  }
  return out;
}

async function gunzip(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  // the body is gzip; some proxies already unpack it
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return new TextDecoder().decode(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(stream).text();
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (day: string, n: number) => iso(new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY));

// Which reports to fetch from `since` up to yesterday (UTC): whole months at least 7 days past their end
// as MONTHLY, every other day as DAILY.
export function reportPlan(since: string, now: Date) {
  const last = iso(new Date(now.getTime() - DAY));
  const months: string[] = [];
  const days: string[] = [];
  let d = since;
  while (d <= last) {
    const month = d.slice(0, 7);
    const monthStart = `${month}-01`;
    const nextMonth = iso(new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1)));
    const done = Date.parse(`${nextMonth}T00:00:00Z`) + 7 * DAY <= now.getTime();
    if (done && d === monthStart) {
      months.push(month);
      d = nextMonth;
    } else {
      days.push(d);
      d = addDays(d, 1);
    }
  }
  return { months, days, last };
}

export class SalesError extends Error {}
// Apple answers 400 «Invalid vendor number specified» for an account that has no report yet (before or just
// after the first day in the store). Such a report counts as "not there yet", like a fresh 404.
const NO_REPORT = Symbol("no report");
const noReport = (status: number, text: string) => status === 400 && /invalid vendor number/i.test(text);
export const msgOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function report(deps: Deps, token: string, vendor: string, appleId: string, frequency: "DAILY" | "MONTHLY", date: string): Promise<Units | null | typeof NO_REPORT> {
  const q = new URLSearchParams({
    "filter[frequency]": frequency, "filter[reportDate]": date, "filter[reportSubType]": "SUMMARY",
    "filter[reportType]": "SALES", "filter[vendorNumber]": vendor, "filter[version]": "1_0",
  });
  const r = await deps.fetch(`${ASC}/v1/salesReports?${q}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/a-gzip" } });
  if (r.status === 404) return null;
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const e = j?.errors?.[0];
    if (noReport(r.status, `${e?.detail ?? ""} ${e?.title ?? ""}`)) return NO_REPORT;
    if (r.status === 401) throw new SalesError("Downloads: Schlüssel ungültig oder abgelaufen (401)");
    if (r.status === 403) throw new SalesError("Downloads: Der Schlüssel darf keine Verkaufsberichte lesen (403). Er braucht die Rolle Sales, Finance oder Admin.");
    throw new SalesError(`Downloads: ${e?.detail ?? e?.title ?? `HTTP ${r.status}`}`);
  }
  return parseReport(await gunzip(new Uint8Array(await r.arrayBuffer())), appleId);
}

export type Downloads = {
  since: string;
  total: Units;
  days: { day: string; downloads: number | null; redownloads: number | null; updates: number | null }[];   // null = report not there yet
  months: { month: string; downloads: number }[];
  note?: { tone: "muted" | "error"; text: string };   // every report was refused as «no report yet»
};

export const NOTE_FIRST = "Apple hat noch keinen Verkaufsbericht. Der erste kommt etwa einen Tag nach dem Start.";
export const NOTE_VENDOR = "Apple hat seit über einer Woche keinen Verkaufsbericht und meldet «Invalid vendor number». Prüfe ASC_VENDOR_NUMBER (App Store Connect → Zahlungen und Finanzberichte, oben links).";

// Downloads of one app (Apple ID from /v1/apps) from `since` (YYYY-MM-DD) up to yesterday.
export async function downloads(deps: Deps, token: string, vendor: string, appleId: string, since: string): Promise<Downloads> {
  const now = deps.now();
  const plan = reportPlan(since, now);
  const total = zero();
  const add = (u: Units) => { total.downloads += u.downloads; total.redownloads += u.redownloads; total.updates += u.updates; };
  const jobs: (() => Promise<void>)[] = [];
  const months: Downloads["months"] = [];
  const days: Downloads["days"] = [];
  let asked = 0, refused = 0;
  const get = async (frequency: "DAILY" | "MONTHLY", date: string) => {
    asked++;
    const u = await report(deps, token, vendor, appleId, frequency, date);
    if (u === NO_REPORT) refused++;
    return u;
  };
  for (const m of plan.months) jobs.push(async () => {
    const r = await get("MONTHLY", m);
    const u = r && r !== NO_REPORT ? r : zero();
    add(u);
    months.push({ month: m, downloads: u.downloads });
  });
  const recent = iso(new Date(now.getTime() - 2 * DAY));
  for (const d of plan.days) jobs.push(async () => {
    const r = await get("DAILY", d);
    const u = r === NO_REPORT ? null : r;
    if (u) add(u);
    // no report: nothing sold that day, or Apple is not done yet (the last two days); refused: not there yet
    const x = u ?? (r !== NO_REPORT && d < recent ? zero() : null);
    days.push({ day: d, downloads: x?.downloads ?? null, redownloads: x?.redownloads ?? null, updates: x?.updates ?? null });
  });
  // a few at a time (Apple allows about 3600 calls an hour)
  for (let i = 0; i < jobs.length; i += 8) await Promise.all(jobs.slice(i, i + 8).map((j) => j()));
  months.sort((a, b) => a.month.localeCompare(b.month));
  days.sort((a, b) => a.day.localeCompare(b.day));
  const out: Downloads = { since, total, days, months };
  if (asked && refused === asked) {
    const old = now.getTime() - Date.parse(`${since}T00:00:00Z`) > 8 * DAY;
    out.note = old ? { tone: "error", text: NOTE_VENDOR } : { tone: "muted", text: NOTE_FIRST };
  }
  return out;
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;
