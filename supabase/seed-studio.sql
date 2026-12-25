-- Seed template: create one studio and its first owner invite.
-- Run in the Supabase SQL editor AFTER 0001 and 0002. Edit the three values below first.
-- The owner then signs in at /studio with that email; the invite is claimed on first sign-in.
-- Do not put keys, passwords or secrets in this file.

with s as (
  insert into public.studios (slug, name, plan, plan_ends_at)
  values (
    'your-studio-slug',          -- web-friendly short name: letters, numbers, dashes
    'Your Studio Name',
    'trial',                     -- trial | starter | studio | pro | own
    current_date + 14            -- plan end date
  )
  returning id
)
insert into public.studio_invites (studio_id, email, role)
select id, lower('owner@example.com'), 'owner' from s;   -- the owner's admin login email (Mail B)
