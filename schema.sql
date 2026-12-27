-- شغّل هذا الملف كاملا مرة واحدة في Supabase: SQL Editor ثم New query ثم Run
create table if not exists public.records(
  coll text not null, id text not null, data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(), primary key(coll,id));
create table if not exists public.profiles(
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text, name text,
  role text not null default 'none' check (role in ('accountant','management','reception','none')));

alter table public.records  enable row level security;
alter table public.profiles enable row level security;

create or replace function public.my_role() returns text language sql stable security definer set search_path=public as $$
  select coalesce((select role from public.profiles where user_id=auth.uid()),'none') $$;
-- القراءة: المحاسب والإدارة كل شيء. الاستقبال الأطفال والجلسات وأسماء الأخصائيين فقط
create or replace function public.can_read(c text) returns boolean language sql stable security definer set search_path=public as $$
  select case public.my_role()
    when 'accountant' then true when 'management' then true
    when 'reception' then c in ('kids','sessions','staff') else false end $$;
-- الكتابة: المحاسب كل شيء. الإدارة الأخصائيين وأسعارهم. الاستقبال الأطفال والجلسات
create or replace function public.can_write(c text) returns boolean language sql stable security definer set search_path=public as $$
  select case public.my_role()
    when 'accountant' then true
    when 'management' then c in ('staff','staffprices')
    when 'reception'  then c in ('kids','sessions') else false end $$;

drop policy if exists rec_select on public.records; drop policy if exists rec_insert on public.records;
drop policy if exists rec_update on public.records; drop policy if exists rec_delete on public.records;
create policy rec_select on public.records for select to authenticated using (public.can_read(coll));
create policy rec_insert on public.records for insert to authenticated with check (public.can_write(coll));
create policy rec_update on public.records for update to authenticated using (public.can_write(coll)) with check (public.can_write(coll));
create policy rec_delete on public.records for delete to authenticated using (public.my_role()='accountant');  -- المسح للمحاسب فقط

drop policy if exists prof_select on public.profiles; drop policy if exists prof_update on public.profiles;
create policy prof_select on public.profiles for select to authenticated using (user_id=auth.uid() or public.my_role()='accountant');
create policy prof_update on public.profiles for update to authenticated using (public.my_role()='accountant') with check (public.my_role()='accountant');

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into public.profiles(user_id,email) values(new.id,new.email) on conflict do nothing; return new; end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
insert into public.profiles(user_id,email) select id,email from auth.users on conflict do nothing;

alter table public.records replica identity default;
do $$ begin alter publication supabase_realtime add table public.records; exception when duplicate_object then null; end $$;

-- أول محاسب (أنت): غيّر البريد ثم شغّل السطر التالي
-- update public.profiles set role='accountant' where email='YOUR@EMAIL.COM';
