-- Supabase SQL Editor에서 실행하세요. 다시 실행해도 기존 카드 행은 삭제하지 않습니다.
begin;

create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid()
    references auth.users (id) on delete cascade,
  title text not null
    check (char_length(btrim(title)) between 1 and 120),
  link text not null
    check (
      char_length(btrim(link)) between 8 and 2048
      and link ~* '^https?://'
    ),
  text text not null
    check (text ~ '[^[:space:]]' and char_length(text) <= 2000),
  category text not null default '기타'
    check (char_length(btrim(category)) between 1 and 50),
  tags text[] not null default '{}'::text[]
    check (cardinality(tags) <= 4),
  favorite boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists links_user_created_at_idx
  on public.links (user_id, created_at desc);

-- 기존 links 테이블에도 회원 탈퇴 시 해당 회원의 카드가 함께 삭제되도록 보장합니다.
do $$
declare
  user_id_column smallint;
  existing_foreign_key record;
begin
  select attnum into user_id_column
  from pg_attribute
  where attrelid = 'public.links'::regclass
    and attname = 'user_id'
    and not attisdropped;

  if user_id_column is null then
    raise exception 'public.links.user_id 컬럼이 필요합니다.';
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.links'::regclass
      and confrelid = 'auth.users'::regclass
      and contype = 'f'
      and conkey = array[user_id_column]
      and confdeltype = 'c'
  ) then
    for existing_foreign_key in
      select conname
      from pg_constraint
      where conrelid = 'public.links'::regclass
        and confrelid = 'auth.users'::regclass
        and contype = 'f'
        and conkey = array[user_id_column]
    loop
      execute format(
        'alter table public.links drop constraint %I',
        existing_foreign_key.conname
      );
    end loop;

    alter table public.links
      add constraint links_user_id_auth_users_fkey
      foreign key (user_id) references auth.users (id) on delete cascade;
  end if;
end;
$$;

alter table public.links enable row level security;

revoke all on table public.links from anon, authenticated;
grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.links to authenticated;

drop policy if exists "links_select_own" on public.links;
create policy "links_select_own" on public.links
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "links_insert_own" on public.links;
create policy "links_insert_own" on public.links
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "links_update_own" on public.links;
create policy "links_update_own" on public.links
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "links_delete_own" on public.links;
create policy "links_delete_own" on public.links
  for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 기존 정책이 있더라도 로그인한 사용자는 자기 행만 접근하게 제한합니다.
drop policy if exists "links_owner_boundary" on public.links;
create policy "links_owner_boundary" on public.links
  as restrictive for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
