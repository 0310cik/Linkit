-- 다중 링크 공유 설정 후 실행합니다. 기존 링크와 공유 카드의 주소는 변경하지 않습니다.
-- 미리보기와 저장 시에만 주소 양끝의 공백과 맨 뒤의 /를 뺀 값으로 비교합니다.
begin;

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
      select 1 from public.links l where l.user_id = v_user_id
        and rtrim(btrim(l.link), '/') = rtrim(btrim(i.link), '/')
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
      select 1 from public.links l where l.user_id = v_user_id
        and rtrim(btrim(l.link), '/') = rtrim(btrim(i.link), '/')
    )
    and not exists (
      select 1 from public.link_share_items prev
      where prev.code = i.code and prev.position = any(p_positions)
        and prev.position < i.position
        and rtrim(btrim(prev.link), '/') = rtrim(btrim(i.link), '/')
    )
  order by i.position
  returning *;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_positions) then
    raise exception '중복되거나 없는 링크가 있어요. 코드를 다시 확인해 주세요.' using errcode = '22023';
  end if;
end;
$$;

revoke all on function public.get_link_share(text), public.import_link_share(text, uuid, integer[], jsonb)
  from public, anon;
grant execute on function public.get_link_share(text), public.import_link_share(text, uuid, integer[], jsonb)
  to authenticated;

commit;
