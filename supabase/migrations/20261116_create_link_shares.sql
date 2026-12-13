-- 6자리 공유 코드를 위한 SQL Editor 설정입니다.
-- 공유 데이터는 30일 뒤 만료되며, 조회는 로그인한 사용자만 할 수 있습니다.
begin;

create table if not exists public.link_shares (
  code text primary key
    check (code ~ '^[A-Z0-9]{6}$'),
  user_id uuid not null
    references auth.users (id) on delete cascade,
  title text not null
    check (char_length(btrim(title)) between 1 and 120),
  link text not null
    check (
      char_length(btrim(link)) between 8 and 2048
      and link ~* '^https?://'
    ),
  text text not null default ''
    check (char_length(text) <= 2000),
  category text not null default '기타'
    check (char_length(btrim(category)) between 1 and 50),
  tags text[] not null default '{}'::text[]
    check (cardinality(tags) <= 4),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists link_shares_expires_at_idx
  on public.link_shares (expires_at);

create table if not exists public.link_share_rate_limits (
  user_id uuid primary key
    references auth.users (id) on delete cascade,
  window_started_at timestamptz not null default now(),
  lookup_count integer not null default 0
);

alter table public.link_shares enable row level security;
alter table public.link_share_rate_limits enable row level security;

grant usage on schema public to authenticated;
revoke all on table public.link_shares from public, anon, authenticated;
revoke all on table public.link_share_rate_limits from public, anon, authenticated;

create or replace function public.create_link_share(
  p_code text,
  p_title text,
  p_link text,
  p_text text,
  p_category text,
  p_tags text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  if p_code is null or p_code !~ '^[A-Z0-9]{6}$' then
    raise exception '공유 코드는 영문자와 숫자 6자리여야 합니다.' using errcode = '22023';
  end if;

  delete from public.link_shares
  where expires_at <= now();

  insert into public.link_shares (
    code,
    user_id,
    title,
    link,
    text,
    category,
    tags
  )
  values (
    p_code,
    v_user_id,
    btrim(p_title),
    btrim(p_link),
    coalesce(p_text, ''),
    coalesce(nullif(btrim(p_category), ''), '기타'),
    coalesce(p_tags, '{}'::text[])
  );
end;
$$;

create or replace function public.get_link_share(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_attempts integer;
  v_payload jsonb;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;

  if p_code is null or p_code !~ '^[A-Z0-9]{6}$' then
    raise exception '영문자와 숫자로 된 6자리 코드를 입력해 주세요.' using errcode = '22023';
  end if;

  insert into public.link_share_rate_limits as limits (
    user_id,
    window_started_at,
    lookup_count
  )
  values (v_user_id, now(), 1)
  on conflict (user_id) do update
  set
    window_started_at = case
      when limits.window_started_at <= now() - interval '1 minute' then now()
      else limits.window_started_at
    end,
    lookup_count = case
      when limits.window_started_at <= now() - interval '1 minute' then 1
      else limits.lookup_count + 1
    end
  returning lookup_count into v_attempts;

  if v_attempts > 12 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  delete from public.link_shares
  where expires_at <= now();

  select jsonb_build_object(
    'title', share.title,
    'link', share.link,
    'text', share.text,
    'category', share.category,
    'tags', share.tags
  )
  into v_payload
  from public.link_shares as share
  where share.code = p_code
    and share.expires_at > now();

  if v_payload is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  return v_payload;
end;
$$;

revoke all on function public.create_link_share(text, text, text, text, text, text[])
  from public, anon, authenticated;
revoke all on function public.get_link_share(text)
  from public, anon, authenticated;
grant execute on function public.create_link_share(text, text, text, text, text, text[])
  to authenticated;
grant execute on function public.get_link_share(text)
  to authenticated;

commit;
