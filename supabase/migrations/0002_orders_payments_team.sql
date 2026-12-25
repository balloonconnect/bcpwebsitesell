-- Phase 2: the rules the admin app relies on, kept in the database so they hold for every client.

-- ---------------------------------------------------------------- order numbers
create table public.order_counters (
  studio_id uuid primary key references public.studios(id) on delete cascade,
  last      int not null default 0
);
alter table public.order_counters enable row level security; -- no policy: only next_order_no() touches it

create function public.next_order_no(sid uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.has_role(sid, array['owner','frontdesk']) then raise exception 'forbidden' using errcode = '42501'; end if;
  insert into order_counters (studio_id, last) values (sid, 1)
  on conflict (studio_id) do update set last = order_counters.last + 1 returning last into n;
  return n;
end $$;

-- Create a booking: finds or creates the customer by phone (last 10 digits), numbers the order. Runs with the caller's rights.
create function public.create_order(sid uuid, cust_name text, cust_phone text, ev_type text, ev_date date, pkg text, amount numeric, prefix text default 'ORD')
returns public.orders language plpgsql set search_path = public as $$
declare cid uuid; o public.orders; ph text := right(regexp_replace(cust_phone, '\D', '', 'g'), 10);
begin
  if length(ph) < 10 then raise exception 'bad_phone' using errcode = 'P0001'; end if;
  insert into customers (studio_id, name, phone) values (sid, cust_name, ph)
  on conflict (studio_id, phone) do update set name = excluded.name returning id into cid;
  insert into orders (studio_id, reference, customer_id, event_type, event_date, package_name, total)
  values (sid, prefix || '-' || lpad(public.next_order_no(sid)::text, 4, '0'), cid, ev_type, ev_date, pkg, amount) returning * into o;
  return o;
end $$;

-- ---------------------------------------------------------------- payments
-- A customer sends proof from the public portal; it waits as 'pending' until staff decide.
create function public.portal_submit_proof(sid uuid, ref text, phone_in text, amount_in numeric, utr_in text, proof text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare oid uuid; pid uuid;
begin
  if amount_in is null or amount_in <= 0 then raise exception 'bad_amount' using errcode = 'P0001'; end if;
  if coalesce(length(trim(utr_in)), 0) < 6 then raise exception 'bad_utr' using errcode = 'P0001'; end if;
  select o.id into oid from orders o join customers c on c.id = o.customer_id
   where o.studio_id = sid and o.reference = ref and right(regexp_replace(c.phone, '\D', '', 'g'), 10) = right(regexp_replace(phone_in, '\D', '', 'g'), 10);
  if oid is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  insert into payments (studio_id, order_id, amount, utr, mode, status, proof_path) values (sid, oid, amount_in, upper(trim(utr_in)), 'UPI', 'pending', proof) returning id into pid;
  return pid;
end $$;

-- Staff decide a pending payment. Approving may correct the amount, refuses a total above the order value,
-- and moves a new booking from enquiry or quote to "advance paid".
create function public.decide_payment(pid uuid, decision text, verified_amount numeric default null)
returns public.payments language plpgsql set search_path = public as $$
declare p public.payments; paid numeric; tot numeric;
begin
  if decision not in ('verified','rejected') then raise exception 'bad_decision' using errcode = 'P0001'; end if;
  update payments set status = decision, amount = coalesce(verified_amount, amount), decided_by = public.current_uid()
   where id = pid and status = 'pending' returning * into p;
  if p.id is null then raise exception 'not_pending_or_forbidden' using errcode = 'P0002'; end if;
  if decision = 'verified' then
    select sum(amount) into paid from payments where order_id = p.order_id and status = 'verified';
    select total into tot from orders where id = p.order_id;
    if paid > tot then raise exception 'overpaid: verified payments % exceed the order value %', paid, tot using errcode = 'P0001'; end if;
    update orders set stage = 'advance' where id = p.order_id and stage in ('enquiry','quote');
  end if;
  return p;
end $$;

-- ---------------------------------------------------------------- stages
-- One step forward or any step back; skipping ahead is refused. Delivered stamps the date used for review requests.
create function public.set_stage(oid uuid, to_stage text) returns public.orders
language plpgsql set search_path = public as $$
declare o public.orders; seq text[] := array['enquiry','quote','advance','shoot','album','delivered']; a int; b int;
begin
  select * into o from orders where id = oid;
  if o.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  a := array_position(seq, o.stage); b := array_position(seq, to_stage);
  if b is null then raise exception 'bad_stage' using errcode = 'P0001'; end if;
  if b > a + 1 then raise exception 'skipped_stage: move one step at a time' using errcode = 'P0001'; end if;
  update orders set stage = to_stage, delivered_at = case when to_stage = 'delivered' then current_date else null end where id = oid returning * into o;
  if o.id is null or o.stage <> to_stage then raise exception 'forbidden' using errcode = '42501'; end if;
  return o;
end $$;

-- ---------------------------------------------------------------- list view (adds customer and money received)
create view public.order_summaries with (security_invoker = true) as
select o.id, o.studio_id, o.reference, o.event_type, o.event_date, o.package_name, o.total, o.stage, o.delivered_at, o.review_sent_at, o.created_at,
       c.name as customer_name, c.phone,
       coalesce((select sum(p.amount) from payments p where p.order_id = o.id and p.status = 'verified'), 0) as paid
from orders o join customers c on c.id = o.customer_id;

-- ---------------------------------------------------------------- team invites
create table public.studio_invites (
  studio_id  uuid not null references public.studios(id) on delete cascade,
  email      text not null check (email = lower(email)),
  role       text not null check (role in ('owner','editor','frontdesk')),
  created_at timestamptz not null default now(),
  primary key (studio_id, email)
);
alter table public.studio_invites enable row level security;
create policy invites_owner on public.studio_invites for all to authenticated using (public.has_role(studio_id, array['owner'])) with check (public.has_role(studio_id, array['owner']));

-- Called after sign-in: turns any invite for the signed-in email into a membership (plan limits still apply).
create function public.claim_invites() returns int
language plpgsql security definer set search_path = public, auth as $$
declare em text; n int := 0; r record;
begin
  select lower(email) into em from auth.users where id = public.current_uid();
  if em is null then return 0; end if;
  for r in select * from studio_invites where email = em loop
    insert into studio_members (studio_id, user_id, email, role) values (r.studio_id, public.current_uid(), em, r.role) on conflict do nothing;
    delete from studio_invites where studio_id = r.studio_id and email = em;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------- usage for the meter
create function public.studio_usage(sid uuid) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'ordersThisMonth', (select count(*) from orders where studio_id = sid and created_at >= date_trunc('month', now())),
    'adminLogins',     (select count(*) from studio_members where studio_id = sid))
$$;

grant execute on function public.portal_submit_proof(uuid, text, text, numeric, text, text) to anon, authenticated;
grant execute on function public.create_order(uuid, text, text, text, date, text, numeric, text), public.decide_payment(uuid, text, numeric),
  public.set_stage(uuid, text), public.claim_invites(), public.studio_usage(uuid) to authenticated;
revoke execute on function public.next_order_no(uuid) from anon;
