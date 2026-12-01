-- Create notifications table for admin/superadmin real-time notifications

create type notification_type as enum ('admin', 'superadmin', 'system');

create table if not exists public.notifications (
  id uuid primary key default uuid_generate_v4(),
  user_id uuid references auth.users(id) on delete set null,
  type notification_type not null default 'admin',
  message text not null,
  is_read boolean not null default false,
  target_role notification_type not null default 'admin',
  target_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

-- Indexes for performance
create index if not exists notifications_user_id_idx on public.notifications (user_id);
create index if not exists notifications_target_role_idx on public.notifications (target_role);
create index if not exists notifications_is_read_idx on public.notifications (is_read);
create index if not exists notifications_created_at_idx on public.notifications (created_at desc);

-- RLS policies
alter table public.notifications enable row level security;

-- Users can view their own notifications
create policy notifications_user_select on public.notifications
  for select using (user_id = auth.uid());

-- Users can mark their own notifications as read
create policy notifications_user_update on public.notifications
  for update using (user_id = auth.uid());

-- Superadmins can see everything
create policy notifications_superadmin_select on public.notifications
  for select using (
    auth.uid() in (
      select id from public.profiles where role = 'superadmin'
    )
  );

-- Superadmins can delete notifications
create policy notifications_superadmin_delete on public.notifications
  for delete using (
    auth.uid() in (
      select id from public.profiles where role = 'superadmin'
    )
  );

-- Grant read/write access to authenticated roles
grant select on public.notifications to authenticated;
grant update on public.notifications to authenticated;
grant delete on public.notifications to authenticated;
grant insert on public.notifications to authenticated;
