# Linkit 다중 링크 공유

## Supabase에 적용하기

다중 공유가 이미 설정된 프로젝트는 SQL Editor에서 **[20261216010000_ignore_trailing_link_slashes.sql](../supabase/migrations/20261216010000_ignore_trailing_link_slashes.sql)**만 실행합니다. 다중 공유를 처음 설정할 때는 [다중 링크 공유 SQL](../supabase/migrations/20261216000000_multi_link_shares.sql)을 먼저 실행합니다.

1. Supabase Dashboard에서 Linkit 프로젝트를 선택하고 **SQL Editor → New query**를 엽니다.
2. 위 파일의 첫 줄부터 마지막 `commit;`까지 전부 붙여 넣고 **Run**을 누릅니다. 실행 중 오류가 나면 변경 전체가 취소됩니다.
3. 아래 확인 쿼리를 별도 창에서 실행합니다. `items_rls`와 `import_ready`가 모두 `true`이고 `missing_items`가 0이면 됩니다.
4. 로컬에서 `npm run dev`로 앱을 열고 아래의 두 계정 시연을 진행합니다. 웹 앱에는 기존 공개 키만 필요합니다.

```sql
select
  (select relrowsecurity from pg_class where oid = 'public.link_share_items'::regclass) as items_rls,
  has_function_privilege('authenticated',
    'public.import_link_share(text,uuid,integer[],jsonb)', 'execute') as import_ready,
  (select count(*) from public.link_shares s
   where s.expires_at > now() and not exists (
     select 1 from public.link_share_items i where i.code = s.code and i.position = 1
   )) as missing_items;
```

빈 Supabase 프로젝트를 처음 설정하는 경우에만 다음 파일을 순서대로 실행합니다.

1. [개인 링크와 사용자별 접근 정책](../supabase/migrations/20261116_create_links.sql)
2. [기존 공유 코드와 조회 횟수 제한](../supabase/migrations/20261116_create_link_shares.sql)
3. [설명 필수 및 태그 선택 정책](../supabase/migrations/20261214000000_require_link_description_allow_empty_tags.sql)
4. [다중 링크 공유](../supabase/migrations/20261216000000_multi_link_shares.sql)
5. [주소 끝의 슬래시를 무시하는 중복 검사](../supabase/migrations/20261216010000_ignore_trailing_link_slashes.sql)

각 SQL이 공유 함수를 다시 정의하므로 위 순서대로 실행합니다.

## 발표용 시연

1. A 계정에 링크를 11개 이상 준비합니다. 검색하거나 카테고리를 정한 뒤 **다중 선택 → 전체 선택**을 누릅니다. 화면에 정렬된 결과 중 앞의 10개만 선택되는 것을 보여 줍니다.
2. **전체 선택 해제**를 누르고 서로 다른 주소 3개를 고릅니다. 첫 번째 주소는 B 계정에 미리 저장해 둡니다. **선택한 링크 공유하기**로 받은 6자리 코드를 확인합니다.
3. A 계정에서 두 번째 원본의 제목을 바꿉니다. B 계정으로 로그인해 **링크 불러오기**에 코드를 넣습니다. 첫 번째 카드는 ‘이미 저장된 링크’로 표시되고 두 번째 카드에는 공유 당시 제목이 보입니다.
4. 세 번째 카드의 체크를 풀고 **선택한 링크 1개 추가**를 누릅니다. 두 번째 카드만 B 계정에 저장되고 즐겨찾기는 꺼져 있습니다.
5. 기존 단일 코드로도 같은 화면에서 **내 링크에 추가**가 되는지 확인합니다. 예전에 설명 없이 공유한 카드는 설명 입력 후 저장합니다.

## 핵심 코드 설명

### 선택한 링크를 어떻게 기억하나요?

[Home.jsx](../src/pages/Home.jsx)의 `selectedIds`는 카드 번호를 기억하는 React 상태입니다. `null`이면 일반 모드이고, 빈 배열이면 선택 모드에서 아직 고른 카드가 없는 상태입니다. 선택 취소 또는 공유 성공 시 `null`로 돌아갑니다.

```js
const ids = visibleLinks.slice(0, MAX_SHARED_LINKS).map((link) => link.id)
```

`visibleLinks`는 검색, 카테고리, 즐겨찾기, 정렬을 적용한 목록입니다. `slice`는 앞에서 최대 10개를 꺼내고 `map`은 각 카드의 ID만 모읍니다. 필터 변경 시 기존 선택은 유지되고 숨겨진 선택 수가 보입니다. 전체 선택을 누르면 지금 보이는 결과로 교체합니다.

### 코드 하나가 어떻게 여러 카드를 가리키나요?

| 저장 위치 | 역할 |
| --- | --- |
| `links` | 각 계정의 개인 카드입니다. 기존 행과 접근 정책을 유지합니다. |
| `link_shares` | 코드, 발급자, 발급일, 만료일과 저장 시 확인할 임의의 번호를 보관합니다. |
| `link_share_items` | 같은 코드 아래 1~10번 순서로 제목, URL, 설명, 카테고리, 태그를 보관합니다. |
| `link_share_rate_limits` | 로그인한 사용자별로 1분에 12번까지 코드를 조회할 수 있게 합니다. |

예를 들어 코드 `A1B2C3` 아래 1번, 2번, 3번 카드가 있으면 코드 한 개와 카드 세 개가 연결됩니다. 이를 1:N 관계라고 합니다.

[createLinkShareCode](../src/lib/linkShareCode.js)는 기존 방식으로 영문 대문자와 숫자 중 6자리를 뽑습니다. 코드가 겹치면 최대 5번까지 발급을 시도합니다. 서버의 `create_link_share_batch`는 선택한 ID로 로그인한 사람의 카드만 찾아 내용을 복사합니다. 원본과 연결된 외래 키가 없어 원본 변경이나 삭제에 영향을 받지 않습니다. 발급자의 ID와 즐겨찾기는 상대방에게 보내지 않습니다.

이전 단일 코드의 내용은 1번 항목으로 복사합니다. 한 장은 이전과 같이 카드 한 개의 형식으로, 여러 장은 `items` 목록으로 돌려줍니다. 만료 시점부터 조회와 저장을 차단하고, SQL 적용 시와 이후 코드 발급·조회 때 만료된 부모를 정리합니다. `ON DELETE CASCADE`로 자식도 함께 삭제됩니다.

### 중복이나 일부 저장은 어떻게 막나요?

[불러오기 모달](../src/components/LinkImportDialog.jsx)은 이미 저장된 URL을 제외하고, 한 목록 안에서 같은 URL은 처음 한 번만 선택할 수 있게 합니다. 일반 추가·수정과 공유 불러오기 모두 비교할 때만 앞뒤 공백과 맨 끝의 `/`를 제거합니다. 예를 들어 `https://example.com`과 `https://example.com/`은 같은 주소로 봅니다. 설명이 빈 경우 직접 입력한 값을 저장합니다.

`get_link_share`가 미리보기와 함께 돌려준 `import_token`은 같은 코드가 만료 후 재발급되더라도 다른 묶음을 잘못 가져오지 않도록 합니다. `import_link_share`는 이 번호와 만료일을 확인하고 같은 사용자의 가져오기 요청을 순서대로 처리합니다. 저장 직전 중복을 다시 확인하고, 선택한 카드들을 한 번의 `INSERT`로 저장합니다. 저장한 개수가 요청한 개수와 다르면 오류를 내고 전부 되돌립니다. 이처럼 모두 성공하거나 모두 취소되는 성질을 **원자성**이라고 합니다.
