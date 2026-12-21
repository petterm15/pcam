-- PCAM cloud setup. Paste all of this into Supabase → SQL Editor → New query → Run. Safe to run twice.

-- 1. Projects: one row per edit, private to the person who made it.
create table if not exists public.projects (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null default 'My video',
  data jsonb not null default '{}'::jsonb,
  device text,
  updated_at timestamptz not null default now()
);
create index if not exists projects_user_updated on public.projects (user_id, updated_at desc);
alter table public.projects enable row level security;
drop policy if exists "own projects" on public.projects;
create policy "own projects" on public.projects
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- 2. Clips: a private storage bucket; everyone only sees the folder named after their own user id.
insert into storage.buckets (id, name, public)
values ('media', 'media', false)
on conflict (id) do nothing;
drop policy if exists "own media read" on storage.objects;
drop policy if exists "own media write" on storage.objects;
drop policy if exists "own media update" on storage.objects;
drop policy if exists "own media delete" on storage.objects;
create policy "own media read" on storage.objects for select to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media write" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media update" on storage.objects for update to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media delete" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- 3. Only 5 accounts (the free plan's 1 GB of clips = 200 MB each). Change the 5 to allow more people later.
create or replace function public.pcam_limit_signups() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from auth.users) >= 5 then
    raise exception 'PCAM_FULL: this PCAM is full (5 people)';
  end if;
  return new;
end $$;
drop trigger if exists pcam_limit_signups on auth.users;
create trigger pcam_limit_signups before insert on auth.users
  for each row execute function public.pcam_limit_signups();
