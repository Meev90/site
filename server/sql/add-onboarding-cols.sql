
alter table public.serials
  add column if not exists store_name text,
  add column if not exists snapchat text,
  add column if not exists instagram text,
  add column if not exists tiktok text,
  add column if not exists onboarded_at timestamptz;
