
alter table public.serials
  add column if not exists disabled boolean not null default false,
  add column if not exists store_name text,
  add column if not exists snapchat text,
  add column if not exists instagram text,
  add column if not exists tiktok text,
  add column if not exists onboarded_at timestamptz;

create table if not exists public.app_settings (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists public.staff (
  email text primary key,
  name text not null,
  role text not null check (role in ('admin', 'support')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_threads (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  user_email text,
  visitor_name text,
  topic text,
  topic_label text,
  status text not null default 'open',
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.chat_threads
  add column if not exists visitor_name text,
  add column if not exists topic text,
  add column if not exists topic_label text;

create unique index if not exists chat_threads_open_device_idx
  on public.chat_threads (device_id)
  where status = 'open';

create table if not exists public.chat_messages (
  id bigserial primary key,
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  sender text not null check (sender in ('user', 'staff')),
  staff_email text,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_thread_idx on public.chat_messages (thread_id, created_at);

alter table public.app_settings enable row level security;
alter table public.staff enable row level security;
alter table public.chat_threads enable row level security;
alter table public.chat_messages enable row level security;

revoke all on table public.app_settings from anon, authenticated;
revoke all on table public.staff from anon, authenticated;
revoke all on table public.chat_threads from anon, authenticated;
revoke all on table public.chat_messages from anon, authenticated;

grant select, insert, update, delete on table public.app_settings to service_role;
grant select, insert, update, delete on table public.staff to service_role;
grant select, insert, update, delete on table public.chat_threads to service_role;
grant select, insert, update, delete on table public.chat_messages to service_role;
grant usage, select on all sequences in schema public to service_role;

insert into public.app_settings (key, value) values
  ('support_whatsapp', ''),
  ('support_note', '')
on conflict (key) do nothing;
