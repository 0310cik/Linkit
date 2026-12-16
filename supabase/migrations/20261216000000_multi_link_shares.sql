-- 기존 링크와 단일 공유 코드를 유지하면서 한 코드에 카드 1~10개를 연결합니다.
begin;

-- 예전 카드 정보는 그대로 두고, 새 코드는 부모에 발급 정보만 기록합니다.
-- 미리보기에서 받은 임의의 번호로 저장해야 같은 코드가 재발급되어도 다른 카드가 저장되지 않습니다.
alter table public.link_shares
  add column if not exists import_token uuid not null default gen_random_uuid(),
  alter column title drop not null,
  alter column link drop not null,
  alter column text drop not null,
  alter column text drop default,
  alter column category drop not null,
  alter column category drop default,
  alter column tags drop not null,
  alter column tags drop default;

-- 원본 링크 ID 대신 공유 당시의 다섯 필드를 복사합니다.
create table if not exists public.link_share_items (
  code text not null references public.link_shares(code) on delete cascade,
  position integer not null check (position between 1 and 10),
  title text not null check (char_length(btrim(title)) between 1 and 120),
  link text not null check (char_length(btrim(link)) between 8 and 2048 and link ~* '^https?://'),
  text text not null check (char_length(text) <= 2000),
  category text not null check (char_length(btrim(category)) between 1 and 7),
  tags text[] not null check (cardinality(tags) <= 4),
  primary key (code, position)
);

alter table public.link_share_items enable row level security;
revoke all on table public.link_share_items from public, anon, authenticated;

-- 기존 코드의 첫 카드를 복사합니다. 발급일, 만료일, 조회 기록은 바꾸지 않습니다.
insert into public.link_share_items (code, position, title, link, text, category, tags)
select code, 1, title, link, text, category, tags
from public.link_shares
where title is not null and expires_at > now()
on conflict (code, position) do nothing;

create or replace function public.create_link_share_batch(p_code text, p_link_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if p_code is null or p_code !~ '^[A-Z0-9]{6}$' then
    raise exception '공유 코드는 영문자와 숫자 6자리여야 합니다.' using errcode = '22023';
  end if;
  if coalesce(cardinality(p_link_ids), 0) not between 1 and 10
     or cardinality(p_link_ids) <> (select count(distinct id) from unnest(p_link_ids) as ids(id)) then
    raise exception '서로 다른 링크를 1~10개 선택해 주세요.' using errcode = '22023';
  end if;

  delete from public.link_shares where expires_at <= now();
  -- 기본 만료일은 30일 뒤입니다. 코드가 겹치면 23505 오류가 나고 앱이 다시 시도합니다.
  insert into public.link_shares (code, user_id) values (p_code, v_user_id);

  -- 전달받은 순서를 기록하고, 내 링크 중 태그 제한을 지킨 것만 복사합니다.
  insert into public.link_share_items (code, position, title, link, text, category, tags)
  select p_code, ids.ord, btrim(l.title), btrim(l.link), l.text, btrim(l.category), l.tags
  from unnest(p_link_ids) with ordinality as ids(id, ord)
  join public.links l on l.id = ids.id and l.user_id = v_user_id
  where not exists (
    select 1 from unnest(l.tags) as t(tag) where tag is null or char_length(tag) > 10
  );
  get diagnostics v_count = row_count;

  -- 하나라도 없거나 다른 사람의 링크면 위에서 만든 코드까지 모두 취소합니다.
  if v_count <> cardinality(p_link_ids) then
    raise exception '내 링크와 태그 길이를 확인한 뒤 다시 시도해 주세요.' using errcode = '22023';
  end if;
end;
$$;

-- 이전 버전 앱의 단일 공유 요청도 본인의 실제 카드와 일치해야 합니다.
create or replace function public.create_link_share(
  p_code text, p_title text, p_link text, p_text text, p_category text, p_tags text[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.links
  where user_id = auth.uid() and title = p_title and link = p_link
    and text = coalesce(p_text, '') and category = coalesce(nullif(btrim(p_category), ''), '기타')
    and tags = coalesce(p_tags, '{}'::text[])
  limit 1;

  perform public.create_link_share_batch(p_code, array[v_id]);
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
  v_token uuid;
  v_items jsonb;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if p_code is null or p_code !~ '^[A-Z0-9]{6}$' then
    raise exception '영문자와 숫자로 된 6자리 코드를 입력해 주세요.' using errcode = '22023';
  end if;

  -- 기존처럼 없는 코드도 조회 횟수에 포함합니다. 한 묶음은 한 번으로 셉니다.
  insert into public.link_share_rate_limits as limits (user_id, window_started_at, lookup_count)
  values (v_user_id, now(), 1)
  on conflict (user_id) do update set
    window_started_at = case when limits.window_started_at <= now() - interval '1 minute'
      then now() else limits.window_started_at end,
    lookup_count = case when limits.window_started_at <= now() - interval '1 minute'
      then 1 else limits.lookup_count + 1 end
  returning lookup_count into v_attempts;

  if v_attempts > 12 then
    return jsonb_build_object('error', 'rate_limited');
  end if;

  delete from public.link_shares where expires_at <= now();

  select s.import_token, jsonb_agg(jsonb_build_object(
    'title', i.title, 'link', i.link, 'text', i.text, 'category', i.category, 'tags', i.tags,
    'already_saved', exists (
      select 1 from public.links l where l.user_id = v_user_id and btrim(l.link) = btrim(i.link)
    )
  ) order by i.position)
  into v_token, v_items
  from public.link_shares s join public.link_share_items i on i.code = s.code
  where s.code = p_code and s.expires_at > now()
  group by s.import_token;

  if v_items is null then
    return jsonb_build_object('error', 'not_found');
  end if;

  -- 한 장은 예전 앱도 읽을 수 있게 제목과 주소 등을 바로 돌려줍니다.
  return jsonb_build_object('import_token', v_token) ||
    case when jsonb_array_length(v_items) = 1 then v_items -> 0
      else jsonb_build_object('items', v_items) end;
end;
$$;

create or replace function public.import_link_share(
  p_code text, p_token uuid, p_positions integer[], p_descriptions jsonb default '{}'
)
returns setof public.links
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_count integer;
begin
  if v_user_id is null then
    raise exception '로그인이 필요합니다.' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_positions), 0) not between 1 and 10 then
    raise exception '가져올 링크를 1~10개 선택해 주세요.' using errcode = '22023';
  end if;

  -- 같은 사용자가 여러 탭에서 동시에 불러와도 순서대로 중복을 확인합니다.
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text, 0));
  -- 6자리 코드만으로 조회 제한을 우회할 수 없도록 미리보기 번호도 확인합니다.
  perform 1 from public.link_shares
  where code = p_code and import_token = p_token and expires_at > now()
  for share;
  if not found then
    raise exception '코드가 올바르지 않거나 만료되었어요.' using errcode = '22023';
  end if;

  -- 한 번의 INSERT로 저장합니다. 예전 카드의 빈 설명만 직접 입력한 값으로 채웁니다.
  return query
  insert into public.links (user_id, title, link, text, category, tags, favorite)
  select v_user_id, i.title, btrim(i.link),
    case when i.text ~ '[^[:space:]]' then i.text else p_descriptions ->> i.position::text end,
    i.category, i.tags, false
  from public.link_share_items i
  where i.code = p_code and i.position = any(p_positions)
    and not exists (
      select 1 from public.links l where l.user_id = v_user_id and btrim(l.link) = btrim(i.link)
    )
    and not exists (
      select 1 from public.link_share_items prev
      where prev.code = i.code and prev.position = any(p_positions)
        and prev.position < i.position and btrim(prev.link) = btrim(i.link)
    )
  order by i.position
  returning *;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_positions) then
    raise exception '중복되거나 없는 링크가 있어요. 코드를 다시 확인해 주세요.' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.create_link_share_batch(text, uuid[]),
  public.create_link_share(text, text, text, text, text, text[]),
  public.get_link_share(text), public.import_link_share(text, uuid, integer[], jsonb)
  from public, anon, authenticated;
grant execute on function public.create_link_share_batch(text, uuid[]),
  public.create_link_share(text, text, text, text, text, text[]),
  public.get_link_share(text), public.import_link_share(text, uuid, integer[], jsonb)
  to authenticated;

-- 부모 코드를 지우면 해당 코드의 카드도 함께 지워집니다.
delete from public.link_shares where expires_at <= now();
commit;
