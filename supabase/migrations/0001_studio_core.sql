-- Studio OS core schema. One database can hold many studios (hosted plans), or one studio (own accounts plan).
-- Every row carries studio_id; row level security keeps one studio away from another's rows.
-- Run in order in the Supabase SQL editor, or with `supabase db push`.


-- ---------------------------------------------------------------- studios
create table public.studios (
  id            uuid primary key default gen_random_uuid(),
  slug          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,38}$'),
  name          text not null,
  plan          text not null default 'trial' check (plan in ('trial','starter','studio','pro','own')),
  plan_ends_at  date,
  -- Public settings (the same shape as src/lib/studio/types.ts). Never put secrets here.
  settings      jsonb not null default '{}'::jsonb,
  referred_by   uuid references public.studios(id),
  created_at    timestamptz not null default now()
);

create table public.studio_domains (
  domain     text primary key check (domain = lower(domain)),
  studio_id  uuid not null references public.studios(id) on delete cascade,
  verified   boolean not null default false
);

create table public.studio_members (
  studio_id  uuid not null references public.studios(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  email      text not null,
  role       text not null check (role in ('owner','editor','frontdesk')),
  created_at timestamptz not null default now(),
  primary key (studio_id, user_id)
);
create index on public.studio_members (user_id);

create table public.plan_limits (
  plan             text primary key,
  orders_per_month int,   -- null means unlimited
  admin_logins     int
);
insert into public.plan_limits values
  ('trial', 30, 3), ('starter', 15, 1), ('studio', 60, 3), ('pro', null, null), ('own', null, null);

-- ---------------------------------------------------------------- access helpers
create function public.current_uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;

create function public.has_role(sid uuid, roles text[]) returns boolean
language sql stable security definer set search_path = public as
$$ select exists (select 1 from studio_members m where m.studio_id = sid and m.user_id = public.current_uid() and m.role = any(roles)) $$;

create function public.is_member(sid uuid) returns boolean
language sql stable security definer set search_path = public as
$$ select public.has_role(sid, array['owner','editor','frontdesk']) $$;

-- The only thing the public site may read about a studio: its public settings, found by web address.
create function public.studio_for_host(h text) returns jsonb
language sql stable security definer set search_path = public as
$$
  select jsonb_build_object('id', s.id, 'slug', s.slug, 'plan', s.plan, 'planEndsAt', s.plan_ends_at) || s.settings
  from studios s
  where s.slug = split_part(lower(h), '.', 1)
     or s.id = (select d.studio_id from studio_domains d where d.domain = lower(h) and d.verified)
  limit 1
$$;

-- ---------------------------------------------------------------- business tables
create table public.customers (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid not null references public.studios(id) on delete cascade,
  name       text not null,
  phone      text not null,
  email      text,
  created_at timestamptz not null default now(),
  unique (studio_id, phone)
);

create table public.orders (
  id            uuid primary key default gen_random_uuid(),
  studio_id     uuid not null references public.studios(id) on delete cascade,
  reference     text not null,
  customer_id   uuid not null references public.customers(id),
  event_type    text not null default '',
  event_date    date,
  package_name  text not null default '',
  package       jsonb not null default '{}'::jsonb,   -- inclusions, extras, discount
  total         numeric(12,2) not null check (total >= 0),
  stage         text not null default 'enquiry' check (stage in ('enquiry','quote','advance','shoot','album','delivered')),
  delivered_at  date,
  review_sent_at timestamptz,
  created_at    timestamptz not null default now(),
  unique (studio_id, reference)
);
create index on public.orders (studio_id, stage);
create index on public.orders (studio_id, event_date);

create table public.payments (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid not null references public.studios(id) on delete cascade,
  order_id   uuid not null references public.orders(id) on delete cascade,
  amount     numeric(12,2) not null check (amount > 0),
  utr        text,
  mode       text not null default 'UPI' check (mode in ('UPI','Cash','Bank')),
  status     text not null default 'pending' check (status in ('pending','verified','rejected')),
  proof_path text,
  paid_on    date not null default current_date,
  decided_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
-- The same UTR cannot be verified twice in one studio.
create unique index payments_utr_once on public.payments (studio_id, utr) where status = 'verified' and utr is not null;
create index on public.payments (studio_id, order_id);

create table public.expenses (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid not null references public.studios(id) on delete cascade,
  spent_on   date not null,
  amount     numeric(12,2) not null check (amount > 0),
  category   text not null default 'Other',
  note       text not null default '',
  created_by uuid references auth.users(id)
);
create index on public.expenses (studio_id, spent_on);

create table public.invoices (
  id         uuid primary key default gen_random_uuid(),
  studio_id  uuid not null references public.studios(id) on delete cascade,
  order_id   uuid references public.orders(id) on delete set null,
  number     int not null,
  invoice_no text not null,
  issued_on  date not null,
  body       jsonb not null,            -- the computed invoice (lines, tax, totals)
  unique (studio_id, number)
);

create table public.favourites (
  studio_id  uuid not null references public.studios(id) on delete cascade,
  order_id   uuid not null references public.orders(id) on delete cascade,
  photo_id   text not null,
  position   int not null default 0,
  primary key (order_id, photo_id)
);

create table public.reminders_sent (
  studio_id  uuid not null references public.studios(id) on delete cascade,
  order_id   uuid not null references public.orders(id) on delete cascade,
  key        text not null,             -- e.g. "7" or "overdue-2027-02-12"
  sent_at    timestamptz not null default now(),
  primary key (order_id, key)
);

create table public.audit_log (
  id         bigint generated always as identity primary key,
  studio_id  uuid not null,
  actor      uuid,
  action     text not null,
  table_name text not null,
  row_id     text,
  at         timestamptz not null default now()
);
create index on public.audit_log (studio_id, at desc);

-- ---------------------------------------------------------------- audit trigger (payments and member changes)
create function public.audit() returns trigger language plpgsql security definer set search_path = public as $$
declare r record := coalesce(new, old);
begin
  insert into audit_log (studio_id, actor, action, table_name, row_id)
  values (r.studio_id, public.current_uid(), tg_op, tg_table_name, coalesce(to_jsonb(r)->>'id', to_jsonb(r)->>'user_id'));
  return r;
end $$;
create trigger payments_audit after insert or update or delete on public.payments for each row execute function public.audit();
create trigger members_audit  after insert or update or delete on public.studio_members for each row execute function public.audit();

-- ---------------------------------------------------------------- plan limits, enforced in the database
create function public.enforce_order_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; used int;
begin
  select l.orders_per_month into lim from studios s join plan_limits l on l.plan = s.plan where s.id = new.studio_id;
  if lim is null then return new; end if;
  select count(*) into used from orders where studio_id = new.studio_id and created_at >= date_trunc('month', now());
  if used >= lim then raise exception 'plan_limit_orders: this plan allows % orders a month', lim using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger orders_limit before insert on public.orders for each row execute function public.enforce_order_limit();

create function public.enforce_member_limit() returns trigger language plpgsql security definer set search_path = public as $$
declare lim int; used int;
begin
  select l.admin_logins into lim from studios s join plan_limits l on l.plan = s.plan where s.id = new.studio_id;
  if lim is null then return new; end if;
  select count(*) into used from studio_members where studio_id = new.studio_id;
  if used >= lim then raise exception 'plan_limit_admins: this plan allows % admin logins', lim using errcode = 'P0001'; end if;
  return new;
end $$;
create trigger members_limit before insert on public.studio_members for each row execute function public.enforce_member_limit();

-- A studio keeps at least one owner.
create function public.keep_one_owner() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'owner' and (tg_op = 'DELETE' or new.role <> 'owner')
     and not exists (select 1 from studio_members where studio_id = old.studio_id and role = 'owner' and user_id <> old.user_id) then
    raise exception 'last_owner: a studio needs at least one owner' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;
create trigger members_keep_owner before update or delete on public.studio_members for each row execute function public.keep_one_owner();

-- ---------------------------------------------------------------- row level security
alter table public.studios         enable row level security;
alter table public.studio_domains  enable row level security;
alter table public.studio_members  enable row level security;
alter table public.plan_limits     enable row level security;
alter table public.customers       enable row level security;
alter table public.orders          enable row level security;
alter table public.payments        enable row level security;
alter table public.expenses        enable row level security;
alter table public.invoices        enable row level security;
alter table public.favourites      enable row level security;
alter table public.reminders_sent  enable row level security;
alter table public.audit_log       enable row level security;

create policy plan_limits_read on public.plan_limits for select to authenticated using (true);

create policy studios_read   on public.studios for select to authenticated using (public.is_member(id));
create policy studios_update on public.studios for update to authenticated using (public.has_role(id, array['owner'])) with check (public.has_role(id, array['owner']));
-- Plan and plan_ends_at are changed only by the platform (service role), never by a studio.
-- Supabase grants table-wide privileges to signed-in users by default, and a column revoke cannot undo that,
-- so take the table-wide update away and give back only the columns a studio may edit.
revoke update on public.studios from authenticated;
grant update (name, settings) on public.studios to authenticated;

create policy domains_read  on public.studio_domains for select to authenticated using (public.is_member(studio_id));
create policy domains_write on public.studio_domains for all    to authenticated using (public.has_role(studio_id, array['owner'])) with check (public.has_role(studio_id, array['owner']));

create policy members_read  on public.studio_members for select to authenticated using (public.is_member(studio_id));
create policy members_write on public.studio_members for all    to authenticated using (public.has_role(studio_id, array['owner'])) with check (public.has_role(studio_id, array['owner']));

-- Orders and customers: everyone on the team reads; owner and front desk write.
create policy customers_read  on public.customers for select to authenticated using (public.is_member(studio_id));
create policy customers_write on public.customers for all    to authenticated using (public.has_role(studio_id, array['owner','frontdesk'])) with check (public.has_role(studio_id, array['owner','frontdesk']));
create policy orders_read     on public.orders    for select to authenticated using (public.is_member(studio_id));
create policy orders_write    on public.orders    for all    to authenticated using (public.has_role(studio_id, array['owner','frontdesk'])) with check (public.has_role(studio_id, array['owner','frontdesk']));
-- Editors can read orders but not change them.

-- Payments: only owner and front desk see and decide money.
create policy payments_read  on public.payments for select to authenticated using (public.has_role(studio_id, array['owner','frontdesk']));
create policy payments_write on public.payments for all    to authenticated using (public.has_role(studio_id, array['owner','frontdesk'])) with check (public.has_role(studio_id, array['owner','frontdesk']));

-- Expenses and invoices: owner only.
create policy expenses_all on public.expenses for all to authenticated using (public.has_role(studio_id, array['owner'])) with check (public.has_role(studio_id, array['owner']));
create policy invoices_all on public.invoices for all to authenticated using (public.has_role(studio_id, array['owner','frontdesk'])) with check (public.has_role(studio_id, array['owner','frontdesk']));

create policy favourites_read on public.favourites for select to authenticated using (public.is_member(studio_id));
create policy reminders_all   on public.reminders_sent for all to authenticated using (public.has_role(studio_id, array['owner','frontdesk'])) with check (public.has_role(studio_id, array['owner','frontdesk']));
create policy audit_read      on public.audit_log for select to authenticated using (public.has_role(studio_id, array['owner']));
-- audit_log has no insert policy on purpose: only the trigger (security definer) writes it.

-- ---------------------------------------------------------------- public (customer portal) functions
-- Customers are not users. They look up their own booking with the reference and phone number; nothing else is readable.
create function public.portal_lookup(sid uuid, ref text, phone_in text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'reference', o.reference, 'customerName', c.name, 'eventType', o.event_type, 'eventDate', o.event_date,
    'packageName', o.package_name, 'total', o.total,
    'paid', coalesce((select sum(p.amount) from payments p where p.order_id = o.id and p.status = 'verified'), 0),
    'stage', o.stage)
  from orders o join customers c on c.id = o.customer_id
  where o.studio_id = sid and o.reference = ref and right(regexp_replace(c.phone, '\D', '', 'g'), 10) = right(regexp_replace(phone_in, '\D', '', 'g'), 10)
$$;

create function public.portal_toggle_favourite(sid uuid, ref text, phone_in text, photo text) returns boolean
language plpgsql security definer set search_path = public as $$
declare oid uuid;
begin
  select o.id into oid from orders o join customers c on c.id = o.customer_id
   where o.studio_id = sid and o.reference = ref and right(regexp_replace(c.phone, '\D', '', 'g'), 10) = right(regexp_replace(phone_in, '\D', '', 'g'), 10);
  if oid is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if exists (select 1 from favourites where order_id = oid and photo_id = photo) then
    delete from favourites where order_id = oid and photo_id = photo; return false;
  end if;
  insert into favourites (studio_id, order_id, photo_id, position) values (sid, oid, photo, (select coalesce(max(position), 0) + 1 from favourites where order_id = oid));
  return true;
end $$;

grant execute on function public.studio_for_host(text), public.portal_lookup(uuid, text, text), public.portal_toggle_favourite(uuid, text, text, text) to anon, authenticated;
