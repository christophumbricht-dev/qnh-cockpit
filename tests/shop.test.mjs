// Shop «damals heute»: reading a pasted order mail, coordinates, list helpers (src/shop/logic.js)
// and the table shop_orders (migration 20261224100000_shop_orders.sql) in PGlite.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { checkSpec, counts, filterOrders, geoAdminUrl, nextStatus, parseOrderMail, prevStatus, sizeM, toLV95, yearsText } from "../src/shop/logic.js";

const SPEC = { v: 1, id: "DH-20261224-4KU3", product: "pair", format: "40x30", kind: "luftbild", bbox: [8.255123, 47.540211, 8.268934, 47.546802], zoom: 15.42,
  years: [{ label: "1930", layer: "ch.swisstopo.lubis-luftbilder_schwarzweiss", time: "1930", url: "https://data.geo.admin.ch/x.tif" }, { label: "heute", layer: "ch.swisstopo.swissimage-product", time: "current" }],
  frame: "natur", text: "Unser Dorf {1930}", price: 108 };
const MAIL = `Von: Anna Muster <anna@example.ch>
Betreff: Bild vormerken: Würenlingen 1930/heute (DH-20261224-4KU3)

Guten Tag
Ich möchte dieses Bild vormerken: Damals und heute, 40 × 30 cm.
Preis: CHF 108.–
Link: https://setqnh.ch/zeitreise/#8.26,47.54,15
Bitte melden Sie sich, sobald man bestellen kann.

DH-20261224-4KU3
${JSON.stringify(SPEC)}`;

test("a pasted mail gives order number, spec, link and customer", () => {
  const o = parseOrderMail(MAIL);
  assert.equal(o.id, "DH-20261224-4KU3");
  assert.deepEqual(o.spec, SPEC);
  assert.equal(o.link, "https://setqnh.ch/zeitreise/#8.26,47.54,15");
  assert.equal(o.customer, "Anna Muster <anna@example.ch>");
});

test("wrapped, quoted and quoted-printable mails still parse", () => {
  const json = JSON.stringify(SPEC);
  const wrapped = `> Guten Tag\n> ${json.slice(0, 70)}\n> ${json.slice(70, 160)}\n> ${json.slice(160)}`;
  assert.deepEqual(parseOrderMail(wrapped).spec, SPEC);
  const qp = `x\n${json.slice(0, 50)}=\n${json.slice(50)}`;
  assert.deepEqual(parseOrderMail(qp).spec, SPEC);
  assert.equal(parseOrderMail(`hello@setqnh.ch\n${json}`).customer, "");   // our own address is no customer
});

test("broken or foreign text is refused with a German message", () => {
  assert.throws(() => parseOrderMail("Hallo, wie geht es?"), /keine Bestellung/);
  assert.throws(() => parseOrderMail(JSON.stringify(SPEC).slice(0, 120)), /abgeschnitten/);
  assert.throws(() => parseOrderMail(JSON.stringify({ ...SPEC, bbox: [2, 48, 3, 49] })), /nicht in der Schweiz/);
  assert.throws(() => parseOrderMail(JSON.stringify({ ...SPEC, id: "DH-1" })), /Bestellnummer/);
  assert.match(checkSpec({ ...SPEC, years: [] }), /Jahre/);
  assert.match(checkSpec({ ...SPEC, years: [{ label: "1930" }] }), /Ebene/);
  assert.match(checkSpec({ ...SPEC, bbox: [8.3, 47.5, 8.2, 47.6] }), /stimmen nicht/);
  assert.equal(checkSpec(SPEC), null);
});

test("LV95 coordinates and ground size", () => {
  // Zimmerwald observatory, swisstopo reference: 46.877094 N / 7.465275 E ≈ E 2'602'030, N 1'191'775
  const [e, n] = toLV95(7.465275, 46.877094);
  assert.ok(Math.abs(e - 2602030) < 10 && Math.abs(n - 1191775) < 10, `${e} ${n}`);
  const [w, h] = sizeM(SPEC.bbox);
  assert.ok(w > 1000 && w < 1100 && h > 700 && h < 760, `${w} ${h}`);
  assert.match(geoAdminUrl(SPEC.bbox), /^https:\/\/map\.geo\.admin\.ch\/#\/map\?lang=de&center=26\d{5},12\d{5}&z=11/);
});

test("status flow, counts, filter and year text", () => {
  assert.equal(nextStatus("reserved"), "paid");
  assert.equal(nextStatus("shipped"), null);
  assert.equal(nextStatus("cancelled"), null);
  assert.equal(prevStatus("paid"), "reserved");
  assert.equal(prevStatus("reserved"), null);
  const rows = [
    { id: "a", status: "reserved", created_at: "2026-12-20" },
    { id: "b", status: "paid", created_at: "2026-12-22" },
    { id: "c", status: "shipped", created_at: "2026-12-23" },
    { id: "d", status: "cancelled", created_at: "2026-12-21" },
  ];
  const c = counts(rows);
  assert.equal(c.open, 2);
  assert.equal(c.all, 4);
  assert.equal(c.paid, 1);
  assert.deepEqual(filterOrders(rows).map((r) => r.id), ["b", "a"]);
  assert.deepEqual(filterOrders(rows, "all").map((r) => r.id), ["c", "b", "d", "a"]);
  assert.deepEqual(filterOrders(rows, "shipped").map((r) => r.id), ["c"]);
  assert.equal(yearsText(SPEC), "1930, heute");
  assert.equal(yearsText({ product: "book", years: [1, 2, 3, 4].map((i) => ({ label: String(1900 + i) })) }), "1901 bis 1904 (4 Seiten)");
});

// ---- table shop_orders ----
const read = (f) => readFileSync(new URL(`../supabase/migrations/${f}`, import.meta.url), "utf8");
const ADMIN = "11111111-1111-1111-1111-111111111111", OTHER = "22222222-2222-2222-2222-222222222222";
const db = new PGlite();
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage; create schema vault;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant execute on function auth.uid() to anon, authenticated, service_role;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
grant select, insert, update, delete on storage.objects to authenticated;
create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
create function vault.create_secret(new_secret text, new_name text) returns uuid language sql as $$ insert into vault.secrets (name, secret) values (new_name, new_secret) returning id $$;
create function vault.update_secret(secret_id uuid, new_secret text) returns void language sql as $$ update vault.secrets set secret = new_secret where id = secret_id $$;
create publication supabase_realtime;
insert into auth.users values ('${ADMIN}', 'admin@qnh.test'), ('${OTHER}', 'other@qnh.test');
`);
await db.exec(read("20261013100000_social.sql"));
await db.exec(`insert into public.qnh_admins (user_id) values ('${ADMIN}');`);
await db.exec(read("20261224100000_shop_orders.sql"));
await db.exec(read("20261224100000_shop_orders.sql"));   // safe to run twice
await db.exec(read("20261224200000_shop_reserve.sql"));
await db.exec(read("20261224200000_shop_reserve.sql"));   // safe to run twice

async function as(who, sql, params) {
  const role = who === "service" ? "service_role" : who ? "authenticated" : "anon";
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who && who !== "service" ? who : ""}', false); set role ${role};`);
  try { return await db.query(sql, params); } finally { await db.exec("reset role;"); }
}

test("shop_orders: admins only, checks, updated_at", async () => {
  const spec = JSON.stringify(SPEC);
  await as(ADMIN, "insert into shop_orders (id, spec, customer) values ($1, $2, 'Anna')", [SPEC.id, spec]);
  assert.equal((await as(ADMIN, "select count(*)::int n from shop_orders")).rows[0].n, 1);
  assert.equal((await as(OTHER, "select count(*)::int n from shop_orders")).rows[0].n, 0);
  await assert.rejects(as(null, "select * from shop_orders"));
  await assert.rejects(as(OTHER, "insert into shop_orders (id, spec) values ('DH-20261224-ZZZZ', '{}')"));
  await assert.rejects(as(ADMIN, "insert into shop_orders (id, spec) values ($1, $2)", [SPEC.id, spec]), /duplicate|unique/);
  await assert.rejects(as(ADMIN, "insert into shop_orders (id, spec) values ('X-1', '{}')"));
  await assert.rejects(as(ADMIN, "update shop_orders set status = 'lost' where id = $1", [SPEC.id]));
  const before = (await as(ADMIN, "select updated_at from shop_orders where id = $1", [SPEC.id])).rows[0].updated_at;
  await new Promise((r) => setTimeout(r, 15));
  await as(ADMIN, "update shop_orders set status = 'paid', note = 'bis 15.1.' where id = $1", [SPEC.id]);
  const row = (await as(ADMIN, "select status, note, updated_at from shop_orders where id = $1", [SPEC.id])).rows[0];
  assert.equal(row.status, "paid");
  assert.ok(row.updated_at > before);
  assert.equal((await as(OTHER, "update shop_orders set status = 'shipped' returning id")).rows.length, 0);
});

test("shop_reserve: the website reserves without seeing the table, with checks and limits", async () => {
  const spec = (id, extra = {}) => JSON.stringify({ ...SPEC, id, ...extra });
  const call = (who, sp, email, name = "") => as(who, "select public.shop_reserve($1::jsonb, $2, $3) as id", [sp, email, name]);
  assert.equal((await call(null, spec("DH-20261224-WEB1"), " Kunde@Example.ch ", "Anna <b>Muster</b>")).rows[0].id, "DH-20261224-WEB1");
  const row = (await as(ADMIN, "select status, source, customer, seen_at from shop_orders where id = 'DH-20261224-WEB1'")).rows[0];
  assert.deepEqual([row.status, row.source, row.customer, row.seen_at], ["reserved", "web", "Anna bMuster/b <kunde@example.ch>", null]);
  await assert.rejects(as(null, "select * from shop_orders"));                       // still no reading for visitors
  await assert.rejects(call(null, spec("DH-20261224-WEB1"), "kunde@example.ch"), /duplicate|unique/);
  await assert.rejects(call(null, spec("DH-20261224-WEB2"), "keine-mail"), /email/);
  await assert.rejects(call(null, spec("DH-20261224-WEB3", { bbox: [2, 48, 3, 49] }), "a@b.ch"), /spec/);
  await assert.rejects(call(null, spec("DH-20261224-WEB4", { years: [] }), "a@b.ch"), /spec/);
  await assert.rejects(call(null, spec("DH-20261224-WEB5", { product: "mug" }), "a@b.ch"), /spec/);
  await assert.rejects(call(null, spec("x"), "a@b.ch"), /spec/);
  for (let i = 0; i < 4; i++) await call(null, spec(`DH-20261224-LIM${i}`), "viel@example.ch");
  await call(null, spec("DH-20261224-LIM4"), "viel@example.ch");
  await assert.rejects(call(null, spec("DH-20261224-LIM5"), "viel@example.ch"), /busy/);   // 5 an hour per address
  assert.equal((await call(null, spec("DH-20261224-OTH1"), "andere@example.ch")).rows[0].id, "DH-20261224-OTH1");
  await as(ADMIN, "update shop_orders set seen_at = now() where id = 'DH-20261224-WEB1'");
  assert.ok((await as(ADMIN, "select seen_at from shop_orders where id = 'DH-20261224-WEB1'")).rows[0].seen_at);
});
