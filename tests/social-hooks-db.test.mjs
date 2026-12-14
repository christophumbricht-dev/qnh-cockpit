// Hook tests A/B/C (migration 20261214100000_social_hook_variants.sql) in PGlite: hook_variants frozen with the approval,
// hook_results and the lock only for the server, reels only, studio markers may name a hook.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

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
const SOCIAL = ["20261013100000_social.sql", "20261014120000_social_todo.sql", "20261019100000_social_location.sql", "20261020100000_social_comments.sql", "20261020110000_social_youtube.sql",
  "20261022100000_social_ai_label.sql", "20261023100000_social_comment_reply.sql", "20261023120000_social_topic.sql", "20261024100000_social_made_for_kids.sql"];
await db.exec("create schema if not exists cron; create or replace function cron.schedule(text, text, text) returns bigint language sql as $$ select 1::bigint $$;");
for (const f of SOCIAL) await db.exec(read(f));
await db.exec(read("20261028100000_studio.sql"));
await db.exec(read("20261214100000_social_hook_variants.sql"));
await db.exec(read("20261214100000_social_hook_variants.sql"));   // safe to run twice
await db.exec(`
insert into qnh_admins (user_id) values ('${ADMIN}');
insert into social_accounts (id, app_id, platform, remote_id, handle, token_name)
  values ('aaaaaaaa-0000-0000-0000-000000000001', 'leesidelab', 'instagram', '1789', 'leesidelab', 'meta_token_leesidelab_instagram');
`);
const ACC = "aaaaaaaa-0000-0000-0000-000000000001";
const HOOKS = `'[{"label":"B","path":"p/b.mp4","type":"video/mp4","hook_seconds":3.5},{"label":"C","path":"p/c.mp4","type":"video/mp4","hook_seconds":2.8}]'`;

async function as(who, sql) {
  const role = who === "service" ? "service_role" : who ? "authenticated" : "anon";
  await db.exec(`reset role; select set_config('request.jwt.claim.sub', '${who && who !== "service" ? who : ""}', false); set role ${role};`);
  try { return await db.query(sql); } finally { await db.exec("reset role;"); }
}
const reel = async (kind = "reel") => (await as(ADMIN, `insert into social_posts (account_id, kind, caption, media, hook_variants, hook_results)
  values ('${ACC}', '${kind}', 'Carb ice', '[{"path":"p/a.mp4","type":"video/mp4"}]', ${HOOKS}, '{"B":{"status":"published","media_id":"1"}}') returning id, hook_results`)).rows[0];

test("a draft takes hook_variants; server fields are cleared on insert", async () => {
  const r = await reel();
  assert.equal(r.hook_results, null);
  const v = (await as(ADMIN, `select hook_variants from social_posts where id='${r.id}'`)).rows[0].hook_variants;
  assert.deepEqual(v.map((h) => h.label), ["B", "C"]);
});

test("hook_variants are frozen with the approval; one approval covers A, B and C", async () => {
  const { id } = await reel();
  await as(ADMIN, `update social_posts set status='approved', scheduled_at=now() + interval '1 day' where id='${id}'`);
  await assert.rejects(as(ADMIN, `update social_posts set hook_variants=null where id='${id}'`), /zurückziehen/);
  await as(ADMIN, `update social_posts set status='draft' where id='${id}'`);
  await as(ADMIN, `update social_posts set hook_variants=null where id='${id}'`);
});

test("hook_results and the lock are written by the server only", async () => {
  const { id } = await reel();
  await assert.rejects(as(ADMIN, `update social_posts set hook_results='{"B":{"status":"published","media_id":"9"}}' where id='${id}'`), /Server/);
  await assert.rejects(as(ADMIN, `update social_posts set hook_lock_until=now() where id='${id}'`), /Server/);
  await as("service", `update social_posts set hook_results='{"B":{"status":"failed","error":"x"}}', hook_lock_until=now() where id='${id}'`);
  assert.equal((await as(ADMIN, `select hook_results->'B'->>'status' s from social_posts where id='${id}'`)).rows[0].s, "failed");
});

test("hooks only on reels, at most two", async () => {
  const { id } = await reel("image");
  await assert.rejects(as(ADMIN, `update social_posts set status='approved', scheduled_at=now() + interval '1 day' where id='${id}'`), /nur bei Reels/);
  await assert.rejects(as(ADMIN, `insert into social_posts (account_id, kind, hook_variants) values ('${ACC}', 'reel', '[{},{},{}]')`));
  await assert.rejects(as(ADMIN, `insert into social_posts (account_id, kind, hook_variants) values ('${ACC}', 'reel', '{"B":1}')`));
});

test("a post without hooks behaves as before", async () => {
  const id = (await as(ADMIN, `insert into social_posts (account_id, kind, caption, media) values ('${ACC}', 'reel', 'plain', '[{"path":"p/a.mp4","type":"video/mp4"}]') returning id`)).rows[0].id;
  await as(ADMIN, `update social_posts set status='approved', scheduled_at=now() + interval '1 day' where id='${id}'`);
  assert.equal((await as(ADMIN, `select hook_variants from social_posts where id='${id}'`)).rows[0].hook_variants, null);
});

test("studio markers may name the hook they sit on", async () => {
  const item = (await as(ADMIN, `insert into studio_items (channel, format, title, day) values ('leesidelab/instagram', 'reel', 'Carb ice', '2026-12-20') returning id`)).rows[0].id;
  await as(ADMIN, `insert into studio_markers (item_id, version, at, variant, body) values ('${item}', 1, 1.2, 'B', 'Text zu klein')`);
  await as(ADMIN, `insert into studio_markers (item_id, version, at, body) values ('${item}', 1, 4, 'A bleibt ohne variant')`);
  await assert.rejects(as(ADMIN, `insert into studio_markers (item_id, version, at, variant, body) values ('${item}', 1, 1, 'D', 'x')`));
});
