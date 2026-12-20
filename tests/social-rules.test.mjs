import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { rulesHtml, section } from "../src/social/rules.js";
import { ruleRows } from "../scripts/social-rules.mjs";

test("rulesHtml escapes HTML and knows bold, code, headings", () => {
  assert.equal(rulesHtml("## A\n\n**x** <img src=1> `<b>`"), "<h4>A</h4><p><b>x</b> &lt;img src=1&gt; <code>&lt;b&gt;</code></p>");
});
test("bold may hold code", () => {
  assert.equal(rulesHtml("**a `b*` c** d"), "<p><b>a <code>b*</code> c</b> d</p>");
});
test("rulesHtml nests lists and keeps the numbering after a nested list", () => {
  assert.equal(rulesHtml("1. a\n   - b\n   - c\n2. d\n\ntext"), "<ol><li>a<ul><li>b</li><li>c</li></ul></li><li>d</li></ol><p>text</p>");
});
test("rulesHtml draws a table", () => {
  assert.match(rulesHtml("| a | b |\n|---|---|\n| 1 | 2 |"), /<th>a<\/th><th>b<\/th><\/tr><tr><td>1<\/td><td>2<\/td>/);
});
test("section stops at the next heading of its level", () => {
  assert.equal(section("## A\nx\n### B\ny\n## C\nz", "A"), "x\n### B\ny");
  assert.equal(section("## A", "Z"), null);
});
test("ruleRows needs the short list", () => {
  const files = { "Abnahme-Regeln.md": "# T\n## Muss bei jedem Beitrag\n1. a\n## B\nb", "Hooks.md": "h" };
  assert.deepEqual(ruleRows((f) => files[f]).map((r) => [r.slug, r.body.length > 0]), [["kurz", true], ["hooks", true], ["alle", true]]);
  files["Abnahme-Regeln.md"] += "\n## Downwind (Instagram)\n- c\n## Ende\nd";
  assert.deepEqual(ruleRows((f) => files[f]).slice(3).map((r) => [r.slug, r.title, r.body]), [["kanal-downwind-instagram", "Regeln Downwind", "- c"]]);
  assert.throws(() => ruleRows(() => "x"), /fehlt/);
});

test("tables reel_rules and reel_comment_log: admins only, checked, safe to run twice", async () => {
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
create schema if not exists cron; create or replace function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;
insert into auth.users values ('${ADMIN}', 'admin@qnh.test'), ('${OTHER}', 'other@qnh.test');`);
  await db.exec(read("20261013100000_social.sql"));
  await db.exec(`insert into public.qnh_admins (user_id) values ('${ADMIN}');`);
  await db.exec(read("20261030100000_competitors.sql"));
  await db.exec("update competitor_channels set subscribers = 100, videos = 5, last_checked_at = '2026-12-19T23:30:00Z' where handle = '@74gear'");
  await db.exec(read("20261220200000_reel_rules.sql"));
  await db.exec(read("20261220200000_reel_rules.sql"));
  const as = async (who, sql) => {
    await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who ?? ""}', false); set role ${who ? "authenticated" : "anon"};`);
    try { return await db.query(sql); } finally { await db.exec("reset role;"); }
  };
  // followers per day: what is there today (Swiss day), then one row per successful check, none for a failed one
  await db.exec(`update competitor_channels set subscribers = 130, last_checked_at = '2026-12-21T05:00:00Z', last_error = null where handle = '@74gear';
    update competitor_channels set last_checked_at = '2026-12-22T05:00:00Z', last_error = 'x' where handle = '@74gear'`);
  assert.deepEqual((await as(ADMIN, "select day::text, followers::int from competitor_channel_days order by day")).rows, [{ day: "2026-12-20", followers: 100 }, { day: "2026-12-21", followers: 130 }]);
  await assert.rejects(as(ADMIN, "delete from competitor_channel_days"));
  await as(ADMIN, "insert into reel_week_notes (week, body) values ('2026-12-14', 'Text')");
  await assert.rejects(as(ADMIN, "insert into reel_week_notes (week, body) values ('2026-12-15', 'Text')"));
  // one lab per channel: run twice, old rows stay Leeside, one note per channel and week, only real channel names
  await db.exec(read("20261219100000_reel_lab.sql"));
  for (let i = 0; i < 2; i++) await db.exec(read("20261221100000_reel_lab_channels.sql"));
  await as(ADMIN, "insert into reel_week_notes (week, body) values ('2026-12-14', 'Neu') on conflict (channel, week) do update set body = excluded.body");
  await as(ADMIN, "insert into reel_week_notes (week, body, channel) values ('2026-12-14', 'DWN', 'downwind/instagram')");
  assert.deepEqual((await as(ADMIN, "select channel, body from reel_week_notes order by channel")).rows, [{ channel: "downwind/instagram", body: "DWN" }, { channel: "leesidelab/instagram", body: "Neu" }]);
  await as(ADMIN, "update competitor_channels set channels = '{airspaceunfolded/youtube,leesidelab/youtube}' where handle = '@74gear'");
  await as(ADMIN, "insert into competitor_channels (handle, note, platform, channels) values ('@x.y', '', 'instagram', '{downwind/instagram}')");
  for (const bad of ["{x}", "{downwind/instagram,}", "{\"a b/youtube\"}", "{null}"]) await assert.rejects(as(ADMIN, `update competitor_channels set channels = '${bad}' where handle = '@74gear'`));
  await assert.rejects(as(ADMIN, "update competitor_channels set subscribers = 1 where handle = '@74gear'"));
  await assert.rejects(as(ADMIN, "insert into reel_lessons (title, channel) values ('Test', 'tiktok')"));
  await as(ADMIN, "insert into reel_rules (slug, title, body) values ('kurz', 'Kurzfassung', '- a')");
  await as(ADMIN, "insert into reel_comment_log (video_id, status) values ('v1', 'skipped')");
  await as(ADMIN, "insert into reel_comment_log (video_id, status) values ('v1', 'done') on conflict (video_id) do update set status = excluded.status");
  assert.equal((await as(ADMIN, "select status from reel_comment_log")).rows[0].status, "done");
  await assert.rejects(as(ADMIN, "insert into reel_comment_log (video_id, status) values ('v2', 'x')"));
  for (const t of ["reel_rules", "reel_comment_log", "competitor_channel_days", "reel_week_notes"]) {
    assert.equal((await as(OTHER, `select * from ${t}`)).rows.length, 0);
    await assert.rejects(as(null, `select * from ${t}`));
  }
  await assert.rejects(as(OTHER, "insert into reel_comment_log (video_id) values ('v3')"));
  await db.close();
});
