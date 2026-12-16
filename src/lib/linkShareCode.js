const CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
const CODE_LENGTH = 6
export const MAX_LINK_TAGS = 4
export const MAX_LINK_TAG_LENGTH = 10
export const MAX_CATEGORY_LENGTH = 7
export const MAX_SHARED_LINKS = 10

// 저장할 주소는 그대로 두고, 중복을 비교할 때만 끝의 슬래시를 뺍니다.
export function linkComparisonKey(url) {
  return url.trim().replace(/\/+$/, '')
}

export function linkComparisonPattern(key) {
  // 주소 속 점과 물음표 등이 정규식 기호로 해석되지 않도록 합니다.
  const literal = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return `^[[:space:]]*${literal}/*[[:space:]]*$`
}

export function createLinkShareCode() {
  if (!globalThis.crypto?.getRandomValues) {
    throw new Error('보안 코드 생성을 지원하지 않는 브라우저예요.')
  }

  let code = ''
  while (code.length < CODE_LENGTH) {
    const randomBytes = globalThis.crypto.getRandomValues(new Uint8Array(12))
    for (const byte of randomBytes) {
      // 252 is the largest multiple of the alphabet size below 256.
      if (byte >= 252) continue
      code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
      if (code.length === CODE_LENGTH) break
    }
  }

  return code
}

export function parseLinkShareCode(value) {
  const code = String(value || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    throw new Error('영문자와 숫자로 된 6자리 코드를 입력해 주세요.')
  }
  return code
}

export async function copyShareCode(code) {
  try {
    await navigator.clipboard.writeText(code)
    return 'copied'
  } catch {
    return 'manual'
  }
}

export function validateSharedLink(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('공유 카드 정보를 읽을 수 없어요.')
  }

  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  const link = typeof payload.link === 'string' ? payload.link.trim() : ''
  const text = typeof payload.text === 'string' ? payload.text : ''
  const category = typeof payload.category === 'string' ? payload.category.trim() : ''
  const tags = Array.isArray(payload.tags)
    ? [...new Set(payload.tags
      .filter((tag) => typeof tag === 'string')
      .map((tag) => tag.trim())
      .filter(Boolean))]
    : []

  if (!title || title.length > 120) throw new Error('공유된 제목 정보가 올바르지 않아요.')
  if (link.length > 2048) throw new Error('공유된 링크 주소가 너무 길어요.')
  try {
    const parsedUrl = new URL(link)
    if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error()
  } catch {
    throw new Error('공유된 링크 주소가 올바르지 않아요.')
  }
  if (text.length > 2000) throw new Error('공유된 설명이 너무 길어요.')
  if (!category || Array.from(category).length > MAX_CATEGORY_LENGTH) {
    throw new Error(`카테고리는 최대 ${MAX_CATEGORY_LENGTH}글자까지 가능합니다.`)
  }
  if (tags.length > MAX_LINK_TAGS) throw new Error('공유된 태그는 최대 4개까지만 가능합니다.')
  if (tags.some((tag) => Array.from(tag).length > MAX_LINK_TAG_LENGTH)) {
    throw new Error(`각 태그는 최대 ${MAX_LINK_TAG_LENGTH}글자까지 가능합니다.`)
  }

  return { title, link, text, category, tags }
}

export function getLinkShareErrorMessage(error) {
  if (['PGRST202', 'PGRST205', '42P01', '42883'].includes(error?.code)) {
    return '공유 기능 설정이 필요해요. 잠시 후 다시 시도해 주세요.'
  }
  if (error?.code === '42501') return '다시 로그인한 뒤 시도해 주세요.'
  if (['23514', '23502'].includes(error?.code)) return '링크의 설명, 카테고리와 태그를 확인해 주세요.'
  if (error?.code === '23505') return '공유 코드가 겹쳤어요. 다시 시도해 주세요.'
  if (/fetch|network|timeout|load failed/i.test(error?.message || '')) {
    return '네트워크 연결을 확인한 뒤 다시 시도해 주세요.'
  }
  if (error?.code === '22023' || error instanceof Error) return error.message
  return '공유 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
}

export function prepareSharedLinks(data, savedLinks = []) {
  if (data?.error === 'rate_limited') {
    throw new Error('코드 확인 요청이 너무 많아요. 1분 뒤 다시 시도해 주세요.')
  }
  if (data?.error === 'not_found') {
    throw new Error('코드가 올바르지 않거나 만료되었어요. 공유받은 코드를 다시 확인해 주세요.')
  }

  // 단일 카드도 배열로 감싸면 미리보기와 중복 검사를 같이 처리할 수 있어요.
  const items = data?.items ?? [data]
  if (!Array.isArray(items) || !items.length || items.length > MAX_SHARED_LINKS) {
    throw new Error('공유 목록을 읽을 수 없어요.')
  }
  const saved = new Set(savedLinks.map((item) => linkComparisonKey(item.link)))
  const seen = new Set()
  return items.map((item, index) => {
    const card = validateSharedLink(item)
    const key = linkComparisonKey(card.link)
    const reason = item.already_saved || saved.has(key)
      ? '이미 저장된 링크'
      : seen.has(key) ? '공유 목록 내 중복 링크' : ''
    seen.add(key)
    return { ...card, position: index + 1, reason, selected: !reason, description: '' }
  })
}
