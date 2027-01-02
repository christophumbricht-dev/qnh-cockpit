// Deno tests for the downloads (Sales and Trends) with a mocked App Store Connect: npm run test:functions
import { assert, assertEquals, assertMatch } from "jsr:@std/assert@1";
import { downloads, parseReport, reportPlan } from "./sales.ts";
import { storeStatus, type Deps } from "./status.ts";

const HEAD = ["Provider", "Provider Country", "SKU", "Developer", "Title", "Version", "Product Type Identifier", "Units", "Developer Proceeds",
  "Begin Date", "End Date", "Customer Currency", "Country Code", "Currency of Proceeds", "Apple Identifier"].join("\t");
const row = (type: string, units: number, id = "APP1", country = "CH") =>
  ["APPLE", "US", "downwind", "QNH", "Downwind", "1.0", type, units, "0", "01/01/2027", "01/01/2027", "CHF", country, "CHF", id].join("\t");
const tsv = (...rows: string[]) => [HEAD, ...rows].join("\n") + "\n";

async function gzip(text: string) {
  const stream = new Blob([new TextEncoder().encode(text)]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

Deno.test("parseReport: first downloads, redownloads and updates of one app only", () => {
  const u = parseReport(tsv(row("1", 3), row("1F", 2, "APP1", "DE"), row("3", 1), row("7", 5), row("1", 9, "OTHER"), row("IA1", 4)), "APP1");
  assertEquals(u, { downloads: 5, redownloads: 1, updates: 5 });
  assertEquals(parseReport("", "APP1"), { downloads: 0, redownloads: 0, updates: 0 });
});

Deno.test("reportPlan: whole old months as MONTHLY, the rest day by day up to yesterday", () => {
  const p = reportPlan("2027-01-01", new Date("2027-01-03T10:00:00Z"));
  assertEquals(p, { months: [], days: ["2027-01-01", "2027-01-02"], last: "2027-01-02" });
  // 20 March: January and February done (February ended more than a week ago), March day by day
  const q = reportPlan("2027-01-01", new Date("2027-03-20T10:00:00Z"));
  assertEquals(q.months, ["2027-01", "2027-02"]);
  assertEquals(q.days.length, 19);
  assertEquals(q.days[0], "2027-03-01");
  // 5 March: February is too fresh for its monthly report, so its days are read one by one
  const r = reportPlan("2027-01-15", new Date("2027-03-05T10:00:00Z"));
  assertEquals(r.months, []);
  assertEquals(r.days[0], "2027-01-15");
  assertEquals(r.days.at(-1), "2027-03-04");
  // launch in the middle of a month: that month is never read as a whole
  assertEquals(reportPlan("2027-01-15", new Date("2027-04-20T10:00:00Z")).months, ["2027-02", "2027-03"]);
});

function salesFetch(files: Record<string, string | number>, calls: string[] = []) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname !== "/v1/salesReports") return new Response("{}", { status: 404 });
    assertEquals(url.searchParams.get("filter[vendorNumber]"), "85012345");
    assertEquals(url.searchParams.get("filter[reportType]"), "SALES");
    assertMatch(new Headers(init?.headers).get("Authorization") ?? "", /^Bearer /);
    const date = url.searchParams.get("filter[reportDate]")!;
    calls.push(`${url.searchParams.get("filter[frequency]")} ${date}`);
    const f = files[date];
    if (f === undefined) return new Response(JSON.stringify({ errors: [{ code: "NOT_FOUND" }] }), { status: 404 });
    if (f === 400) return new Response(JSON.stringify({ errors: [{ status: "400", code: "PARAMETER_ERROR.INVALID", title: "A parameter has an invalid value", detail: "Invalid vendor number specified. Try again." }] }), { status: 400 });
    if (typeof f === "number") return new Response(JSON.stringify({ errors: [{ detail: "nope" }] }), { status: f });
    return new Response(await gzip(f), { status: 200 });
  }) as typeof fetch;
}

const base = (fetchFn: typeof fetch, now: string): Deps => ({ fetch: fetchFn, now: () => new Date(now), asc: null, codemagicToken: null });

Deno.test("downloads: days add up, a missing old day is 0, a missing recent day is still pending", async () => {
  const files = { "2027-01-01": tsv(row("1", 4), row("7", 1)), "2027-01-03": tsv(row("1", 2), row("3", 1)) };
  const d = await downloads(base(salesFetch(files), "2027-01-06T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01");
  assertEquals(d.total, { downloads: 6, redownloads: 1, updates: 1 });
  assertEquals(d.days.map((x) => [x.day, x.downloads]), [
    ["2027-01-01", 4], ["2027-01-02", 0], ["2027-01-03", 2], ["2027-01-04", null], ["2027-01-05", null],
  ]);
});

Deno.test("downloads: monthly reports for old months, days for the rest", async () => {
  const calls: string[] = [];
  const files = { "2027-01": tsv(row("1", 40)), "2027-02-01": tsv(row("1", 3)) };
  const d = await downloads(base(salesFetch(files, calls), "2027-02-10T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01");
  assertEquals(d.months, [{ month: "2027-01", downloads: 40 }]);
  assertEquals(d.total.downloads, 43);
  assertEquals(calls.filter((c) => c.startsWith("MONTHLY")), ["MONTHLY 2027-01"]);
  assertEquals(calls.filter((c) => c.startsWith("DAILY")).length, 9);   // 1. to 9. February
});

Deno.test("downloads: 403 says which role the key needs", async () => {
  const err = await downloads(base(salesFetch({ "2027-01-01": 403 }), "2027-01-02T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01").then(() => null, (e) => e);
  assertMatch(String(err?.message), /Rolle Sales/);
});

Deno.test("storeStatus: downloads only with vendor number and downloads_since", async () => {
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const der = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey));
  const key = { issuer: "ISSUER", keyId: "KEY123", privateKey: btoa(String.fromCharCode(...der)) };
  const sales = salesFetch({ "2027-01-01": tsv(row("1", 7)) });
  const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/v1/salesReports") return sales(input, init);
    if (url.pathname === "/v1/apps") return new Response(JSON.stringify({ data: [{ id: "APP1", attributes: { name: "Downwind" } }] }));
    return new Response(JSON.stringify({ data: [], results: [] }));
  }) as typeof fetch;
  const now = "2027-01-02T08:00:00Z";

  const without = await storeStatus({ ...base(fetchFn, now), asc: key }, ["ch.umbricht.downwind"], { since: "2027-01-01" });
  assertEquals(without.configured.sales, false);
  assertEquals(without.apps["ch.umbricht.downwind"].downloads, undefined);

  const withVendor = await storeStatus({ ...base(fetchFn, now), asc: key, sales: { vendor: "85012345", key: null } }, ["ch.umbricht.downwind"], { since: "2027-01-01" });
  assertEquals(withVendor.configured.sales, true);
  const dl = withVendor.apps["ch.umbricht.downwind"].downloads as { total: { downloads: number } };
  assertEquals(dl.total.downloads, 7);

  // a separate Sales key with a broken private key: the rest still works, the card says why
  const broken = await storeStatus({ ...base(fetchFn, now), asc: key, sales: { vendor: "85012345", key: { ...key, privateKey: "xx" } } }, ["ch.umbricht.downwind"], { since: "2027-01-01" });
  assert(String(broken.apps["ch.umbricht.downwind"].downloads_error).includes("unlesbar"));
  assertEquals(broken.apps["ch.umbricht.downwind"].name, "Downwind");
});

Deno.test("downloads: «Invalid vendor number» on one day counts as not there yet, the rest still adds up", async () => {
  const files = { "2027-01-01": tsv(row("1", 4)), "2027-01-02": 400 };
  const d = await downloads(base(salesFetch(files), "2027-01-06T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01");
  assertEquals(d.total.downloads, 4);
  assertEquals(d.days.map((x) => [x.day, x.downloads]), [["2027-01-01", 4], ["2027-01-02", null], ["2027-01-03", 0], ["2027-01-04", null], ["2027-01-05", null]]);
  assertEquals(d.note, undefined);
});

Deno.test("downloads: every report refused → a German note, after a week a hint to check the vendor number", async () => {
  const d = await downloads(base(salesFetch({ "2027-01-01": 400 }), "2027-01-02T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01");
  assertEquals(d.days, [{ day: "2027-01-01", downloads: null, redownloads: null, updates: null }]);
  assertEquals(d.note?.tone, "muted");
  assertMatch(String(d.note?.text), /noch keinen Verkaufsbericht/);
  const all400: Record<string, number> = {};
  for (let i = 1; i <= 11; i++) all400[`2027-01-${String(i).padStart(2, "0")}`] = 400;
  const late = await downloads(base(salesFetch(all400), "2027-01-12T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01");
  assertEquals(late.note?.tone, "error");
  assertMatch(String(late.note?.text), /ASC_VENDOR_NUMBER/);
});

Deno.test("downloads: another 400 still fails the block", async () => {
  const fetchFn = (async () => new Response(JSON.stringify({ errors: [{ detail: "Something else" }] }), { status: 400 })) as unknown as typeof fetch;
  const err = await downloads(base(fetchFn, "2027-01-02T08:00:00Z"), "TOKEN", "85012345", "APP1", "2027-01-01").then(() => null, (e) => e);
  assertMatch(String(err?.message), /Something else/);
});
