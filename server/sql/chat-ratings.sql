-- تقييمات العملاء لخدمة الدعم بعد إقفال المحادثة
create table if not exists public.chat_ratings (
  id bigserial primary key,
  thread_id uuid not null references public.chat_threads(id) on delete cascade,
  device_id text not null,
  rating int not null check (rating between 1 and 5),
  note text,
  staff_email text,
  visitor_name text,
  user_email text,
  created_at timestamptz not null default now(),
  unique (thread_id)
);

create index if not exists chat_ratings_created_idx
  on public.chat_ratings (created_at desc);

alter table public.chat_ratings enable row level security;
revoke all on table public.chat_ratings from anon, authenticated;
grant select, insert, update, delete on table public.chat_ratings to service_role;
grant usage, select on all sequences in schema public to service_role;

-- من أغلق المحادثة من الموظفين
alter table public.chat_threads
  add column if not exists closed_by text;
