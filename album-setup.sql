-- إعداد خدمة «ألبومي» للمشتركين فقط في Supabase
-- الصق هذا كله في: SQL Editor ← New query ← Run
-- يمكن تشغيله أكثر من مرة بأمان.

-- 1) جدول الألبوم: طوابع كل مستخدم
create table if not exists public.album (
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  stamp_id   text not null,
  status     text not null check (status in ('have','want')),
  cond       text,
  qty        int  not null default 1 check (qty between 1 and 999),
  note       text check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  primary key (user_id, stamp_id)
);
alter table public.album drop constraint if exists album_cond_check;
alter table public.album add constraint album_cond_check check (cond is null or cond ~ '^M?H?U?$');

-- 2) المشتركون: يُضاف كل حساب جديد هنا تلقائياً وهو «غير مفعّل»
create table if not exists public.members (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text,
  active     boolean not null default false,
  until      date,
  note       text,
  created_at timestamptz not null default now()
);

-- 3) المدراء: أنت فقط
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid())
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or exists (
    select 1 from public.members
    where user_id = auth.uid() and active and (until is null or until >= current_date))
$$;

create or replace function public.handle_new_member() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.members (user_id, email) values (new.id, new.email) on conflict do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created_member on auth.users;
create trigger on_auth_user_created_member after insert on auth.users
  for each row execute function public.handle_new_member();

-- الحسابات الموجودة من قبل
insert into public.members (user_id, email) select id, email from auth.users on conflict do nothing;

-- 4) الصلاحيات
alter table public.album   enable row level security;
alter table public.members enable row level security;
alter table public.admins  enable row level security;

drop policy if exists "album_select_own" on public.album;
drop policy if exists "album_insert_own" on public.album;
drop policy if exists "album_update_own" on public.album;
drop policy if exists "album_delete_own" on public.album;
-- المشترك المفعّل فقط يقرأ ويكتب طوابعه
create policy "album_select_own" on public.album for select to authenticated using (auth.uid() = user_id and public.is_member());
create policy "album_insert_own" on public.album for insert to authenticated with check (auth.uid() = user_id and public.is_member());
create policy "album_update_own" on public.album for update to authenticated using (auth.uid() = user_id and public.is_member()) with check (auth.uid() = user_id and public.is_member());
create policy "album_delete_own" on public.album for delete to authenticated using (auth.uid() = user_id and public.is_member());

drop policy if exists "members_read" on public.members;
drop policy if exists "members_admin_update" on public.members;
-- كل مستخدم يرى حالة اشتراكه فقط، والمدير يرى الجميع ويعدّل
create policy "members_read" on public.members for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "members_admin_update" on public.members for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "admins_read_self" on public.admins;
create policy "admins_read_self" on public.admins for select to authenticated using (user_id = auth.uid());
