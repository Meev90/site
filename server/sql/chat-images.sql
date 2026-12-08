
alter table public.chat_messages
  add column if not exists kind text not null default 'text',
  add column if not exists image_url text;
