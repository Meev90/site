-- نشاط المستخدمين على الموقع
alter table public.serials
  add column if not exists last_seen_at timestamptz,
  add column if not exists active_seconds int not null default 0;
