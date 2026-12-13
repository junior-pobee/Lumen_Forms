create table if not exists public.lf_notification_settings (
  form_id uuid primary key references public.lf_forms(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  recipient_email text not null check (char_length(recipient_email) between 5 and 320 and recipient_email ~* '^[A-Z0-9.!#$%&''*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'),
  enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lf_notification_settings_form_owner_unique unique (form_id, owner_id)
);

alter table public.lf_notification_settings enable row level security;

create policy lf_notification_settings_owner_select on public.lf_notification_settings for select to authenticated using (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.lf_forms f where f.id = form_id and f.owner_id = (select auth.uid())
  )
);

create policy lf_notification_settings_owner_insert on public.lf_notification_settings for insert to authenticated with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.lf_forms f where f.id = form_id and f.owner_id = (select auth.uid())
  )
);

create policy lf_notification_settings_owner_update on public.lf_notification_settings for update to authenticated using (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.lf_forms f where f.id = form_id and f.owner_id = (select auth.uid())
  )
) with check (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.lf_forms f where f.id = form_id and f.owner_id = (select auth.uid())
  )
);

create policy lf_notification_settings_owner_delete on public.lf_notification_settings for delete to authenticated using (
  owner_id = (select auth.uid()) and exists (
    select 1 from public.lf_forms f where f.id = form_id and f.owner_id = (select auth.uid())
  )
);

revoke all on table public.lf_notification_settings from anon;
grant select, insert, update, delete on table public.lf_notification_settings to authenticated;

create table if not exists public.lf_notification_deliveries (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null unique references public.lf_submissions(id) on delete cascade,
  form_id uuid not null references public.lf_forms(id) on delete cascade,
  status text not null default 'processing' check (status in ('processing', 'sent', 'failed')),
  provider_message_id text,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.lf_notification_deliveries enable row level security;
revoke all on public.lf_notification_deliveries from anon, authenticated;
grant all on public.lf_notification_deliveries to service_role;