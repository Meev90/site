
create table if not exists public.serials (
  code text primary key,
  type text not null default 'normal',
  max_uses int,
  email text unique,
  pin_salt text,
  pin_hash text,
  account_at timestamptz,
  store_name text,
  snapchat text,
  instagram text,
  tiktok text,
  onboarded_at timestamptz,
  last_seen_at timestamptz,
  active_seconds int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.devices (
  id bigserial primary key,
  serial_code text not null references public.serials(code) on delete cascade,
  device_id text not null,
  attached_at timestamptz not null default now(),
  unique (serial_code, device_id)
);

create index if not exists devices_device_id_idx on public.devices (device_id);
create index if not exists serials_email_idx on public.serials (email);

alter table public.serials
  add column if not exists disabled boolean not null default false,
  add column if not exists store_name text,
  add column if not exists snapchat text,
  add column if not exists instagram text,
  add column if not exists tiktok text,
  add column if not exists onboarded_at timestamptz,
  add column if not exists last_seen_at timestamptz,
  add column if not exists active_seconds int not null default 0;

create table if not exists public.app_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

insert into public.serials (code, type, max_uses) values
  ('FIRSBI-ADMIN-9090!@', 'admin', null)
on conflict (code) do nothing;

alter table public.serials enable row level security;
alter table public.devices enable row level security;

revoke all on table public.serials from anon, authenticated;
revoke all on table public.devices from anon, authenticated;

alter table public.app_settings enable row level security;
revoke all on table public.app_settings from anon, authenticated;

grant select, insert, update, delete on table public.serials to service_role;
grant select, insert, update, delete on table public.devices to service_role;
grant select, insert, update, delete on table public.app_settings to service_role;
grant usage, select on all sequences in schema public to service_role;
