-- Shop «damals heute»: the website writes a reservation («Vormerken») straight into shop_orders
-- (Christoph 24.12.2026: «weg a»). Visitors are anonymous, so they never touch the table itself:
-- only shop_reserve() below, which checks everything and keeps a limit per hour against spam.
-- Christoph still reads every order in the cockpit before anything is printed. Safe to run more than once.
alter table public.shop_orders add column if not exists source text not null default 'cockpit';
alter table public.shop_orders drop constraint if exists shop_orders_source_check;
alter table public.shop_orders add constraint shop_orders_source_check check (source in ('cockpit', 'web', 'stripe'));
alter table public.shop_orders add column if not exists seen_at timestamptz;   -- opened in the cockpit
create index if not exists shop_orders_web_idx on public.shop_orders (source, created_at desc);

create or replace function public.shop_reserve(p_spec jsonb, p_email text, p_name text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_id text := p_spec->>'id';
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := regexp_replace(trim(coalesce(p_name, '')), '[<>\r\n]', '', 'g');
  b jsonb := p_spec->'bbox';
begin
  if v_email !~ '^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$' or char_length(v_email) > 200 then
    raise exception 'email' using errcode = '22023';
  end if;
  if char_length(v_name) > 100 then raise exception 'name' using errcode = '22023'; end if;
  if jsonb_typeof(p_spec) is distinct from 'object' or octet_length(p_spec::text) > 20000 or p_spec->>'v' is distinct from '1'
     or v_id !~ '^DH-[0-9]{8}-[A-Z0-9]{4}$'
     or coalesce(p_spec->>'product', '') not in ('single', 'pair', 'book')
     or jsonb_typeof(p_spec->'years') is distinct from 'array' or jsonb_array_length(p_spec->'years') not between 1 and 30
     or jsonb_typeof(b) is distinct from 'array' or jsonb_array_length(b) <> 4
     or jsonb_typeof(b->0) <> 'number' or jsonb_typeof(b->1) <> 'number' or jsonb_typeof(b->2) <> 'number' or jsonb_typeof(b->3) <> 'number'
     or (b->>0)::float8 < 5.8 or (b->>2)::float8 > 10.6 or (b->>1)::float8 < 45.7 or (b->>3)::float8 > 47.9
     or (b->>0)::float8 >= (b->>2)::float8 or (b->>1)::float8 >= (b->>3)::float8 then
    raise exception 'spec' using errcode = '22023';
  end if;
  -- spam limits: 40 reservations an hour from the website, 5 an hour per e-mail address
  if (select count(*) from public.shop_orders where source = 'web' and created_at > now() - interval '1 hour') >= 40
     or (select count(*) from public.shop_orders where source = 'web' and created_at > now() - interval '1 hour'
         and customer like '%<' || v_email || '>') >= 5 then
    raise exception 'busy' using errcode = '53400';
  end if;
  insert into public.shop_orders (id, spec, customer, source)
  values (v_id, p_spec, trim(v_name || ' <' || v_email || '>'), 'web');
  return v_id;
end $$;

revoke all on function public.shop_reserve(jsonb, text, text) from public;
grant execute on function public.shop_reserve(jsonb, text, text) to anon, authenticated;
