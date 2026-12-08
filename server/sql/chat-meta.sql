
alter table public.chat_threads
  add column if not exists visitor_name text,
  add column if not exists topic text,
  add column if not exists topic_label text;
