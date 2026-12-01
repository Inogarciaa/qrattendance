-- migration 0012_notifications_fix.sql
--
-- The notifications feature was written against 0009_notifications.sql, but that
-- file used a duplicate migration number, relied on uuid-ossp (not installed),
-- was never applied to the live project, and never added the table to the
-- Realtime publication. This migration is safe to run on a project in any state:
-- it creates what is missing, then normalises the policies.
--
-- Run it in the Supabase SQL editor (or `supabase db push`). Until it runs the
-- API degrades to an empty notification list instead of failing.

-- 1. Enum (guarded: `create type` aborts a re-run without this block).
do $$ begin
  create type notification_type as enum ('admin', 'superadmin', 'system');
exception when duplicate_object then null; end $$;

-- 2. Table. gen_random_uuid() comes from pgcrypto, which 0001 already creates.
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  type notification_type not null default 'admin',
  message text not null,
  is_read boolean not null default false,
  target_role notification_type not null default 'admin',
  target_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_id_idx on public.notifications (user_id);
create index if not exists notifications_target_role_idx on public.notifications (target_role);
create index if not exists notifications_is_read_idx on public.notifications (is_read);
create index if not exists notifications_created_at_idx on public.notifications (created_at desc);

-- 3. Role helpers used by the policies below. SECURITY DEFINER so the policy
--    does not depend on the caller being able to read public.profiles.
create or replace function public.is_superadmin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid()
      and role = 'superadmin'
      and deleted_at is null
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select role::text in ('admin', 'superadmin')
       from public.profiles
      where id = auth.uid() and deleted_at is null),
    false
  );
$$;

-- 4. Row-level security.
alter table public.notifications enable row level security;

-- A row is visible when it is addressed to this user directly, or broadcast to
-- their role (target_user_id is null). Role-targeted rows are what the dashboard
-- needs for the bell to work across admins; the old policy only matched
-- user_id = auth.uid(), which hid every role broadcast from its recipients.
drop policy if exists notifications_user_select on public.notifications;
create policy notifications_user_select on public.notifications
  for select using (
    user_id = auth.uid()
    or target_user_id = auth.uid()
    or (
      target_user_id is null
      and (
        (target_role = 'admin' and public.is_admin())
        or (target_role = 'superadmin' and public.is_superadmin())
        or (target_role = 'system' and public.is_admin())
      )
    )
  );

drop policy if exists notifications_user_update on public.notifications;
create policy notifications_user_update on public.notifications
  for update using (
    user_id = auth.uid() or target_user_id = auth.uid()
  );

-- Superadmins can read and delete everything.
drop policy if exists notifications_superadmin_select on public.notifications;
create policy notifications_superadmin_select on public.notifications
  for select using (public.is_superadmin());

drop policy if exists notifications_superadmin_delete on public.notifications;
create policy notifications_superadmin_delete on public.notifications
  for delete using (public.is_superadmin());

grant select on public.notifications to authenticated;
grant update on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
grant insert on public.notifications to authenticated;

-- 5. Realtime. A table only streams changes after it is added to the
--    supabase_realtime publication. Realtime also enforces the SELECT policies
--    above, which is why the API now hands the browser a real user session.
do $$ begin
  alter publication supabase_realtime add table public.notifications;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;

-- 6. Make PostgREST pick up the new table without a restart.
notify pgrst, 'reload schema';
