-- Shop «damals heute» (Zeitreise Schweiz, Christoph 24.12.2026): orders of prints and books.
-- Until the Stripe start an order is a mail from the website; Christoph pastes it into the cockpit
-- (Projekte → damals heute). The spec holds the exact frame (bbox WGS84), zoom, swisstopo layer and
-- time per image, product, format, frame, own text and price, so the print file can be rebuilt.
-- Customer data, so admins only. Safe to run more than once.
create table if not exists public.shop_orders (
  id          text primary key check (id ~ '^DH-[0-9]{8}-[A-Z0-9]{4}$'),
  status      text not null default 'reserved'
              check (status in ('reserved', 'paid', 'file_ready', 'at_printer', 'shipped', 'cancelled')),
  spec        jsonb not null check (jsonb_typeof(spec) = 'object' and octet_length(spec::text) <= 20000),
  customer    text not null default '' check (char_length(customer) <= 300),
  note        text not null default '' check (char_length(note) <= 4000),
  print_file  text check (char_length(print_file) <= 400),   -- path of the finished print file on the gaming PC
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists shop_orders_status_idx on public.shop_orders (status, created_at desc);

create or replace function public.shop_orders_touch() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists shop_orders_touch on public.shop_orders;
create trigger shop_orders_touch before update on public.shop_orders for each row execute function public.shop_orders_touch();

alter table public.shop_orders enable row level security;
revoke all on public.shop_orders from anon, authenticated;
grant select, insert, update, delete on public.shop_orders to authenticated;
grant select, insert, update, delete on public.shop_orders to service_role;
drop policy if exists "shop_orders: admins" on public.shop_orders;
create policy "shop_orders: admins" on public.shop_orders for all to authenticated
  using ((select public.is_qnh_admin())) with check ((select public.is_qnh_admin()));
